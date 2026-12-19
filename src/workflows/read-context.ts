import { createHash } from "node:crypto";
import { SiyuanCliError } from "../core/errors.js";

export interface ReadContextApi {
  getBlockBreadcrumb: (id: string, signal?: AbortSignal) => Promise<unknown>;
  getChildBlocks: (id: string, signal?: AbortSignal) => Promise<unknown>;
  getBlockKramdowns: (ids: string[], signal?: AbortSignal) => Promise<unknown>;
  getHPathByID: (id: string, signal?: AbortSignal) => Promise<unknown>;
}

export interface ReadContextInput {
  ids: string[];
  maxChars: number;
  sectionChars: number;
  mode?: "auto" | "block";
  offset?: number;
  revision?: string;
}

type Row = Record<string, unknown> & { id: string };
function rows(value: unknown): Row[] {
  if (!Array.isArray(value) || value.some((v) => !v || typeof v.id !== "string")) {
    throw new SiyuanCliError("API_INVALID_RESPONSE", "Expected an ordered block list");
  }
  return value;
}
const isDoc = (r: Row) => r.type === "NodeDocument" || r.type === "d";
const isHeading = (r: Row) => r.type === "NodeHeading" || r.type === "h";
const revisionOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

async function mapLimit<T, R>(items: T[], action: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await action(items[index]);
    }
  }));
  return results;
}

/** Max-min fair water-filling: short contexts release unused budget to longer ones without starving peers. */
function allocateBudgets(needs: number[], maxChars: number, sectionChars: number): number[] {
  const caps = needs.map((need) => Math.min(need, sectionChars));
  const allocations = new Array<number>(needs.length).fill(0);
  let remaining = maxChars;
  while (remaining > 0) {
    const active: number[] = [];
    for (let i = 0; i < needs.length; i++) {
      if (allocations[i] < caps[i]) active.push(i);
    }
    if (active.length === 0) break;
    const share = Math.floor(remaining / active.length);
    if (share === 0) {
      for (const index of active) {
        if (remaining <= 0) break;
        allocations[index] += 1;
        remaining -= 1;
      }
      break;
    }
    for (const index of active) {
      const add = Math.min(caps[index] - allocations[index], share);
      allocations[index] += add;
      remaining -= add;
    }
  }
  return allocations;
}

/** Structural context only: relevance and evidence sufficiency stay with the caller. */
export async function readContext(api: ReadContextApi, input: ReadContextInput) {
  const ids = [...new Set(input.ids)];
  if (!ids.length || ids.length > 20 || ids.some((id) => !/^\d{14}-[a-z0-9]{7}$/.test(id))) {
    throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "--ids requires 1-20 SiYuan block ids");
  }
  if (!Number.isInteger(input.maxChars) || input.maxChars < 1 || input.maxChars > 100_000 ||
      !Number.isInteger(input.sectionChars) || input.sectionChars < 1 || input.sectionChars > 50_000) {
    throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "Character limits must be positive integers (max-chars <= 100000, section-chars <= 50000)");
  }
  const offset = input.offset ?? 0;
  if (!Number.isInteger(offset) || offset < 0 ||
      ((offset > 0 || input.revision) && (input.mode !== "block" || ids.length !== 1))) {
    throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "Continuation requires --mode block and one id; offset must be nonnegative");
  }
  const signal = AbortSignal.timeout(15_000);
  type ContextErrorDetails = { phase: "breadcrumb" | "kramdown"; empty?: boolean; blockType?: string };
  const errors: { ids: string[]; code: string; message: string; details?: ContextErrorDetails }[] = [];
  const warnings: { code: string; message: string }[] = [];
  const recordError = (targetIds: string[], error: unknown, details?: ContextErrorDetails) => {
    const fromError = error instanceof SiyuanCliError && error.details && typeof error.details === "object" &&
      !Array.isArray(error.details) ? error.details as ContextErrorDetails : undefined;
    const resolved = details ?? fromError;
    errors.push({ ids: targetIds, code: error instanceof SiyuanCliError ? error.code : "INTERNAL_ERROR",
      message: error instanceof Error ? error.message : "Unexpected error",
      ...(resolved ? { details: resolved } : {}) });
  };
  const breadcrumbs = await mapLimit(ids, async (id) => {
    try {
      const path = rows(await api.getBlockBreadcrumb(id, signal));
      if (!path.length || !path.some((r) => r.id === id) || !path.some(isDoc)) {
        throw new SiyuanCliError("READ_CONTEXT_NOT_FOUND", "Block or document breadcrumb is unavailable",
          { phase: "breadcrumb" });
      }
      return { id, path };
    } catch (error) {
      recordError([id], error, { phase: "breadcrumb" });
      return null;
    }
  });
  type Group = { id: string; rootID: string; title: string; scope: "section" | "siblings" | "block";
    matches: { id: string; path: Row[] }[] };
  const groups = new Map<string, Group>();
  for (const match of breadcrumbs) {
    if (!match) continue;
    const root = match.path.find(isDoc)!;
    const heading = [...match.path].reverse().find(isHeading);
    const parent = match.path.length > 1 ? match.path[match.path.length - 2] : root;
    const scope = input.mode === "block" ? "block" : heading ? "section" : "siblings";
    const contextId = scope === "block" ? match.id : heading?.id ?? parent.id;
    const key = `${scope}:${contextId}`;
    const group = groups.get(key) ?? { id: contextId, rootID: root.id,
      title: typeof root.name === "string" ? root.name : "", scope, matches: [] };
    group.matches.push(match);
    groups.set(key, group);
  }
  // A selected parent heading already includes its selected subheadings.
  for (const [key, group] of groups) {
    if (group.scope !== "section") continue;
    const ancestor = [...groups.values()].find((candidate) => candidate !== group &&
      candidate.scope === "section" && candidate.rootID === group.rootID &&
      group.matches.every((match) => match.path.some((r) => r.id === candidate.id)));
    if (ancestor) {
      ancestor.matches.push(...group.matches);
      groups.delete(key);
    }
  }
  // Cache document metadata once, including simultaneous contexts from the same document.
  const paths = new Map<string, Promise<unknown>>();
  const loaded = await mapLimit([...groups.values()], async (group) => {
    try {
      if (!paths.has(group.rootID)) paths.set(group.rootID, api.getHPathByID(group.rootID, signal));
      const [hPath, children] = await Promise.all([paths.get(group.rootID),
        group.scope === "block" ? Promise.resolve([]) : api.getChildBlocks(group.id, signal)]);
      let allBlocks: Row[] = group.scope === "block" ? [{ id: group.id }] : rows(children);
      if (group.scope === "section") allBlocks = [{ id: group.id }, ...allBlocks.filter((b) => b.id !== group.id)];
      const priorities = new Set<string>();
      for (const match of group.matches) {
        const ancestor = [...match.path].reverse().find((r) => allBlocks.some((b) => b.id === r.id));
        if (ancestor) priorities.add(ancestor.id);
        // Always fetch the exact hit too, even when it is nested in a large list or quote.
        priorities.add(match.id);
      }
      for (const match of group.matches) if (!allBlocks.some((b) => b.id === match.id)) allBlocks.push({ id: match.id });
      const allCenters = allBlocks.flatMap((b, i) => priorities.has(b.id) ? [i] : []);
      let windowBlocks: Row[] = allBlocks;
      if (group.scope === "siblings") {
        windowBlocks = allBlocks.filter((b, i) => priorities.has(b.id) || allCenters.some((center) => Math.abs(i - center) <= 2));
      }
      if (group.scope === "section") priorities.add(group.id);
      const centers = windowBlocks.flatMap((b, i) => priorities.has(b.id) ? [i] : []);
      const ordered = windowBlocks.map((block, index) => ({ block, index,
        distance: centers.length ? Math.min(...centers.map((center) => Math.abs(center - index))) : index }))
        .sort((a, b) => Number(priorities.has(b.block.id)) - Number(priorities.has(a.block.id)) || a.distance - b.distance || a.index - b.index);
      // Bound both backend work and output; section children are fetched once, not once per hit.
      let estimated = 0;
      const selected = ordered.filter(({ block }) => {
        if (priorities.has(block.id)) return true;
        if (estimated >= input.sectionChars) return false;
        estimated += typeof block.markdown === "string" ? block.markdown.length : 256;
        return true;
      }).slice(0, 80);
      const markdown = await api.getBlockKramdowns(selected.map((b) => b.block.id), signal);
      if (!markdown || typeof markdown !== "object" || Array.isArray(markdown)) {
        throw new SiyuanCliError("API_INVALID_RESPONSE", "Expected a block-to-Markdown mapping");
      }
      return { group, hPath: typeof hPath === "string" ? hPath : null, blocks: allBlocks, allCenters, selected,
        markdown: markdown as Record<string, unknown>, priorities };
    } catch (error) { recordError(group.matches.map((m) => m.id), error); return null; }
  });
  const contexts = [];
  const readable = loaded.filter((result) => result !== null);
  const needs = readable.map(({ group, selected, markdown }) => {
    const start = group.scope === "block" ? offset : 0;
    return selected.reduce((sum, { block }) => {
      const text = markdown[block.id];
      if (typeof text !== "string" || !text) return sum;
      return sum + Math.max(0, text.length - start);
    }, 0);
  });
  const budgets = allocateBudgets(needs, input.maxChars, input.sectionChars);
  const totalAllocated = budgets.reduce((sum, n) => sum + n, 0);
  let sectionCharsCapped = false;
  let emptyBlocksSkipped = 0;
  for (const [contextIndex, result] of readable.entries()) {
    const { group, hPath, blocks, allCenters, selected, markdown, priorities } = result;
    const budget = budgets[contextIndex];
    let sectionRemaining = budget;
    const output: { id: string; markdown: string; offset: number; totalChars: number; revision: string;
      continuation: { id: string; mode: "block"; offset: number; revision: string } | null }[] = [];
    const emitted = new Set<string>();
    const skippedEmpty = new Set<string>();
    const requested = new Set(group.matches.map((match) => match.id));
    const priorityBlocks = selected.filter(({ block }) => {
      const text = markdown[block.id];
      return priorities.has(block.id) && typeof text === "string" && text.length > 0;
    });
    const priorityNeeds = priorityBlocks.map(({ block }) => {
      const text = markdown[block.id] as string;
      const start = group.scope === "block" ? offset : 0;
      return Math.max(0, text.length - start);
    });
    const priorityAlloc = new Map<string, number>();
    const priorityBudgets = allocateBudgets(priorityNeeds, budget, budget);
    priorityBlocks.forEach(({ block }, idx) => priorityAlloc.set(block.id, priorityBudgets[idx]));
    for (const { block } of selected) {
      const text = markdown[block.id];
      const hasKey = Object.hasOwn(markdown, block.id);
      if (typeof text !== "string" || !text) {
        const empty = hasKey && text === "";
        if (!requested.has(block.id) && empty) {
          emptyBlocksSkipped += 1;
          skippedEmpty.add(block.id);
          continue;
        }
        const blockType = typeof block.type === "string" ? block.type : undefined;
        recordError([block.id], new SiyuanCliError("READ_CONTEXT_NOT_FOUND", "Block Markdown is unavailable"),
          { phase: "kramdown", empty, ...(blockType ? { blockType } : {}) });
        continue;
      }
      const revision = revisionOf(text);
      if (input.revision && revision !== input.revision) {
        throw new SiyuanCliError("READ_CONTEXT_CHANGED", "Block changed since the previous read; restart at offset 0");
      }
      const start = group.scope === "block" ? offset : 0;
      if (start > text.length) throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "--offset exceeds block length");
      if (start > 0 && /[\uDC00-\uDFFF]/.test(text[start] ?? "") && /[\uD800-\uDBFF]/.test(text[start - 1])) {
        throw new SiyuanCliError("VALIDATION_INVALID_OPTION", "--offset splits a Unicode surrogate pair");
      }
      const allowance = priorities.has(block.id)
        ? Math.min(sectionRemaining, priorityAlloc.get(block.id) ?? 0)
        : sectionRemaining;
      if (allowance < 1) continue;
      let end = Math.min(text.length, start + allowance);
      // Avoid breaking a Unicode surrogate pair between continuation pages.
      if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
      const excerpt = text.slice(start, end);
      if (!excerpt && start < text.length) continue;
      sectionRemaining -= excerpt.length;
      emitted.add(block.id);
      output.push({ id: block.id, markdown: excerpt, offset: start, totalChars: text.length, revision,
        continuation: end < text.length ? { id: block.id, mode: "block", offset: end, revision } : null });
    }
    output.sort((a, b) => blocks.findIndex((x) => x.id === a.id) - blocks.findIndex((x) => x.id === b.id));
    const coveredBy: Record<string, string> = {};
    for (const match of group.matches) {
      const container = [...match.path].reverse().find((ancestor) => ancestor.id !== match.id &&
        !isHeading(ancestor) && output.some((b) => b.id === ancestor.id && b.offset === 0 && b.continuation === null));
      if (!container) continue;
      const index = output.findIndex((b) => b.id === match.id);
      if (index >= 0) {
        output.splice(index, 1);
        coveredBy[match.id] = container.id;
      }
    }
    for (const id of Object.keys(coveredBy)) {
      while (coveredBy[coveredBy[id]]) coveredBy[id] = coveredBy[coveredBy[id]];
    }
    const omitted = blocks
      .map((block, index) => ({
        block,
        index,
        distance: allCenters.length ? Math.min(...allCenters.map((center) => Math.abs(center - index))) : index
      }))
      .filter(({ block }) => !emitted.has(block.id) && !skippedEmpty.has(block.id))
      .sort((a, b) => a.distance - b.distance || a.index - b.index)
      .map(({ block }) => block);
    const uncoveredIds = group.matches.filter((m) => !emitted.has(m.id)).map((m) => m.id);
    const hasContinuation = output.some((b) => b.continuation !== null);
    const truncated = omitted.length > 0 || hasContinuation;
    const cappedBySection =
      truncated &&
      input.sectionChars < input.maxChars &&
      needs[contextIndex] > input.sectionChars &&
      budget === input.sectionChars &&
      totalAllocated < input.maxChars;
    if (cappedBySection) sectionCharsCapped = true;
    const usedChars = output.reduce((sum, b) => sum + b.markdown.length, 0);
    contexts.push({ id: group.id, rootID: group.rootID, title: group.title, hPath, scope: group.scope,
      matchedIds: group.matches.map((m) => m.id), coveredBy, blocks: output,
      allocatedChars: budget, usedChars,
      ...(cappedBySection ? { truncatedBy: "section-chars" as const } : {}),
      omitted: { count: omitted.length, nextIds: omitted.slice(0, 20).map((b) => b.id), idsTruncated: omitted.length > 20 }, uncoveredIds,
      truncated });
  }
  if (sectionCharsCapped) {
    const message =
      input.sectionChars >= 50_000
        ? `Output was capped at the maximum --section-chars=${input.sectionChars} while --max-chars=${input.maxChars} still had unused budget. Use doc export-md for full documents or --mode block continuation for long blocks.`
        : `Output was capped by --section-chars=${input.sectionChars} while --max-chars=${input.maxChars} still had unused budget. Raise both --max-chars and --section-chars to read more per context.`;
    warnings.push({
      code: "SECTION_CHARS_CAPPED",
      message
    });
  }
  if (!contexts.some((context) => context.blocks.length > 0)) {
    throw new SiyuanCliError("READ_CONTEXT_ALL_FAILED", "No readable context was returned", { errors });
  }
  const returnedChars = contexts.reduce((sum, context) => sum + context.usedChars, 0);
  return { status: errors.length || contexts.some((c) => c.truncated) ? "partial" : "complete",
    requestedIds: ids, returnedChars, contexts, warnings, errors,
    ...(emptyBlocksSkipped > 0 ? { emptyBlocksSkipped } : {}) };
}
