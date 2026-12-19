import { afterEach, describe, expect, it, vi } from "vitest";
import { readContext, type ReadContextApi } from "../../src/workflows/read-context.js";
import { createCli } from "../../src/cli.js";
const id = (n: number) => `20260101000000-${String(n).padStart(7, "0")}`;
const row = (n: number, type = "NodeParagraph") => ({ id: id(n), type, name: `name-${n}` });
const root = row(1, "NodeDocument");
const heading = row(2, "NodeHeading");
const text = (n: number) => `text-${n}`;
function apiOver(over: Partial<ReadContextApi> = {}): ReadContextApi {
  return {
    getBlockBreadcrumb: vi.fn(async (target) => [root, heading, { id: target, type: "NodeParagraph" }]),
    getChildBlocks: vi.fn(async () => [row(3), row(4), row(5)].map(r => ({ ...r, markdown: "short" }))),
    getBlockKramdowns: vi.fn(async (ids) => Object.fromEntries(ids.map(key => [key, text(Number(key.slice(-7)))]))),
    getHPathByID: vi.fn(async () => "/Notes/Example"), ...over
  };
}
const input = { ids: [id(3)], maxChars: 1000, sectionChars: 1000 };
afterEach(() => { process.exitCode = 0; });
describe("read context", () => {
  it("merges same-section hits, preserves document order and sources, and batches Markdown reads", async () => {
    const api = apiOver();
    const result = await readContext(api, { ...input, ids: [id(5), id(3), id(3)] });
    expect(result.status).toBe("complete");
    expect(result.contexts).toHaveLength(1);
    expect(result.contexts[0]).toMatchObject({ id: id(2), rootID: id(1), hPath: "/Notes/Example", scope: "section", uncoveredIds: [] });
    expect(result.contexts[0].blocks.map(b => b.id)).toEqual([id(2), id(3), id(4), id(5)]);
    expect(api.getChildBlocks).toHaveBeenCalledTimes(1);
    expect(api.getBlockKramdowns).toHaveBeenCalledTimes(1);
  });
  it("merges a selected parent section with its selected subheading section", async () => {
    const api = apiOver({ getBlockBreadcrumb: async (target) => target === id(2) ? [root, heading] :
      [root, heading, row(3, "NodeHeading"), { id: target }],
      getChildBlocks: vi.fn(async () => [row(3, "NodeHeading"), row(4)]) });
    const result = await readContext(api, { ...input, ids: [id(2), id(4)] });
    expect(result.contexts).toHaveLength(1);
    expect(result.contexts[0].matchedIds).toEqual([id(2), id(4)]);
    expect(api.getChildBlocks).toHaveBeenCalledTimes(1);
  });
  it("does not repeat an exact hit already included in a complete parent container", async () => {
    const api = apiOver({ getBlockBreadcrumb: async (target) => [root, heading, row(4, "NodeList"), { id: target }],
      getChildBlocks: async () => [row(4, "NodeList")],
      getBlockKramdowns: async (ids) => Object.fromEntries(ids.map(key => [key,
        key === id(4) ? "container with exact nested evidence" : key === id(99) ? "exact nested evidence" : "heading"])) });
    const result = await readContext(api, { ...input, ids: [id(99)] });
    expect(result.contexts[0].coveredBy).toEqual({ [id(99)]: id(4) });
    expect(result.contexts[0].blocks.some(b => b.id === id(99))).toBe(false);
    expect(result.contexts[0].uncoveredIds).toEqual([]);
    expect(result.returnedChars).toBe(result.contexts[0].blocks.reduce((n, b) => n + b.markdown.length, 0));
  });
  it("reads only the sibling window without a heading and reports outside siblings as omitted", async () => {
    const api = apiOver({ getBlockBreadcrumb: async () => [root, row(8)],
      getChildBlocks: async () => Array.from({ length: 12 }, (_, n) => row(n + 3)) });
    const result = await readContext(api, { ...input, ids: [id(8)] });
    expect(result.status).toBe("partial");
    expect(result.contexts[0].scope).toBe("siblings");
    expect(result.contexts[0].blocks.map(b => b.id)).toEqual([6, 7, 8, 9, 10].map(id));
    expect(result.contexts[0].truncated).toBe(true);
    expect(result.contexts[0].omitted.count).toBe(7);
    expect(result.contexts[0].omitted.nextIds).toEqual([5, 11, 4, 12, 3, 13, 14].map(id));
  });
  it("keeps distant and nested exact hits even when surrounding containers are huge", async () => {
    const api = apiOver({ getBlockBreadcrumb: async (target) => [root, heading, row(4, "NodeList"), { id: target }],
      getBlockKramdowns: async (ids) => Object.fromEntries(ids.map(key => [key, key === id(4) ? "x".repeat(9000) : key])) });
    const result = await readContext(api, { ...input, ids: [id(31), id(32)], maxChars: 200, sectionChars: 200 });
    expect(result.contexts[0].uncoveredIds).toEqual([]);
    expect(result.contexts[0].blocks.filter(b => [id(31), id(32)].includes(b.id))).toHaveLength(2);
    expect(result.returnedChars).toBeLessThanOrEqual(200);
    expect(result.contexts[0].truncated).toBe(true);
  });
  it("shares the total budget across documents and reports every omission", async () => {
    const api = apiOver({ getBlockBreadcrumb: async (target) => [row(Number(target.slice(-7)) + 10, "NodeDocument"), { id: target }],
      getChildBlocks: async () => [], getBlockKramdowns: async (ids) => Object.fromEntries(ids.map(key => [key, "x".repeat(100)])) });
    const result = await readContext(api, { ...input, ids: [id(3), id(4), id(5)], maxChars: 60 });
    expect(result.contexts.map(c => c.blocks[0]?.markdown.length)).toEqual([20, 20, 20]);
    expect(result.returnedChars).toBe(60);
  });
  it("can reconstruct a clipped block with revision-checked continuation", async () => {
    const api = apiOver({ getBlockKramdowns: async (ids) => Object.fromEntries(ids.map(key => [key, "abcdef😀ghijklmn"])) });
    const first = await readContext(api, { ...input, mode: "block", maxChars: 7, sectionChars: 7 });
    const b = first.contexts[0].blocks[0];
    expect(b.markdown).toBe("abcdef");
    const next = await readContext(api, { ...input, ...b.continuation!, ids: [id(3)] });
    expect(b.markdown + next.contexts[0].blocks[0].markdown).toBe("abcdef😀ghijklmn");
    await expect(readContext(api, { ...input, mode: "block", offset: 2, revision: "changed" })).rejects.toMatchObject({ code: "READ_CONTEXT_CHANGED" });
  });
  it("keeps good results when one requested id is missing", async () => {
    const api = apiOver({ getBlockBreadcrumb: async (target) => target === id(99) ? [] : [root, heading, { id: target }] });
    const result = await readContext(api, { ...input, ids: [id(3), id(99)] });
    expect(result.status).toBe("partial");
    expect(result.errors).toMatchObject([{ ids: [id(99)], code: "READ_CONTEXT_NOT_FOUND", details: { phase: "breadcrumb" } }]);
    expect(result.contexts[0].blocks.length).toBeGreaterThan(0);
    await expect(readContext(api, { ...input, ids: [id(99)] })).rejects.toMatchObject({ code: "READ_CONTEXT_ALL_FAILED" });
  });
  it("skips empty non-requested context blocks without marking the read partial", async () => {
    const api = apiOver({
      getChildBlocks: async () => [row(3), row(4), row(5)],
      getBlockKramdowns: async (ids) => Object.fromEntries(ids.map((key) => [
        key,
        key === id(4) ? "" : text(Number(key.slice(-7)))
      ]))
    });
    const result = await readContext(api, { ...input, ids: [id(3)] });
    expect(result.status).toBe("complete");
    expect(result.errors).toEqual([]);
    expect(result.emptyBlocksSkipped).toBe(1);
    expect(result.contexts[0].blocks.map((b) => b.id)).toEqual([id(2), id(3), id(5)]);
    expect(result.contexts[0].truncated).toBe(false);
  });
  it("still reports missing kramdown keys and empty requested hits", async () => {
    const missingKey = apiOver({
      getChildBlocks: async () => [row(3), row(4)],
      getBlockKramdowns: async (ids) => Object.fromEntries(
        ids.filter((key) => key !== id(4)).map((key) => [key, text(Number(key.slice(-7)))])
      )
    });
    const missing = await readContext(missingKey, { ...input, ids: [id(3)] });
    expect(missing.status).toBe("partial");
    expect(missing.errors).toMatchObject([{
      ids: [id(4)],
      code: "READ_CONTEXT_NOT_FOUND",
      details: { phase: "kramdown", empty: false, blockType: "NodeParagraph" }
    }]);

    const emptyHit = apiOver({
      getBlockKramdowns: async (ids) => Object.fromEntries(ids.map((key) => [
        key,
        key === id(3) ? "" : text(Number(key.slice(-7)))
      ]))
    });
    const emptyRequested = await readContext(emptyHit, { ...input, ids: [id(3)] });
    expect(emptyRequested.status).toBe("partial");
    expect(emptyRequested.errors).toMatchObject([{
      ids: [id(3)],
      code: "READ_CONTEXT_NOT_FOUND",
      details: { phase: "kramdown", empty: true }
    }]);
  });
  it("rejects invalid inputs before any request", async () => {
    const api = apiOver();
    for (const changes of [{ ids: ["bad"] }, { ids: [] }, { maxChars: 100001 }, { offset: -1 }, { offset: 1 }]) {
      await expect(readContext(api, { ...input, ...changes })).rejects.toMatchObject({ code: "VALIDATION_INVALID_OPTION" });
    }
    expect(api.getBlockBreadcrumb).not.toHaveBeenCalled();
  });
  it("exposes partial context and continuation through the CLI JSON envelope", async () => {
    const write = vi.fn(() => true);
    await createCli({ workflowApi: apiOver(), write }).parseAsync(["workflow", "read-context", "--ids", id(3), "--max-chars", "10", "--json"], { from: "user" });
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: true, command: "workflow.read-context", data: { status: "partial", returnedChars: 10 } });
  });
  it("reclaims unused budget from short contexts so a long block keeps its tail fact", async () => {
    const longText = "a".repeat(8056) + "TARGET_FACT_HERE" + "b".repeat(1683); // 9755 chars
    const shortText = "s".repeat(205);
    const api = apiOver({
      getBlockBreadcrumb: async (target) => [row(Number(target.slice(-7)) + 10, "NodeDocument"), { id: target }],
      getChildBlocks: async () => [],
      getBlockKramdowns: async (ids) => Object.fromEntries(ids.map((key) => [key, key === id(3) ? longText : shortText]))
    });
    const result = await readContext(api, { ids: [id(3), id(4)], maxChars: 12000, sectionChars: 12000 });
    expect(result.status).toBe("complete");
    expect(result.warnings).toEqual([]);
    expect(result.contexts[0].blocks[0].markdown).toContain("TARGET_FACT_HERE");
    expect(result.contexts[0].blocks[0].continuation).toBeNull();
    expect(result.contexts[1].blocks[0].markdown.length).toBe(205);
    expect(result.returnedChars).toBe(9755 + 205);
  });
  it("defaults CLI --section-chars to --max-chars and warns when explicit --section-chars clips with spare budget", async () => {
    const longText = "z".repeat(9755);
    const api = apiOver({
      getBlockBreadcrumb: async (target) => [row(10, "NodeDocument"), { id: target }],
      getChildBlocks: async () => [],
      getBlockKramdowns: async (ids) => Object.fromEntries(ids.map((key) => [key, longText]))
    });
    const write = vi.fn(() => true);
    const cli = createCli({ workflowApi: api, write });
    cli.exitOverride();

    // Without --section-chars, --max-chars 20000 reads the whole 9755-char block.
    await cli.parseAsync(["workflow", "read-context", "--ids", id(3), "--max-chars", "20000", "--json"], { from: "user" });
    const full = JSON.parse(write.mock.calls[0][0]);
    expect(full.data.returnedChars).toBe(9755);
    expect(full.data.warnings).toEqual([]);

    // With explicit --section-chars 6000 under --max-chars 20000, emit SECTION_CHARS_CAPPED.
    await cli.parseAsync(["workflow", "read-context", "--ids", id(3), "--max-chars", "20000", "--section-chars", "6000", "--json"], { from: "user" });
    const capped = JSON.parse(write.mock.calls[1][0]);
    expect(capped.data.returnedChars).toBe(6000);
    expect(capped.data.contexts[0].truncatedBy).toBe("section-chars");
    expect(capped.data.warnings).toContainEqual(expect.objectContaining({ code: "SECTION_CHARS_CAPPED" }));
  });
  it("guides callers to export-md or block continuation when capped at the 50000 section-chars ceiling", async () => {
    const huge = "q".repeat(55_000);
    const api = apiOver({
      getBlockBreadcrumb: async (target) => [row(10, "NodeDocument"), { id: target }],
      getChildBlocks: async () => [],
      getBlockKramdowns: async (ids) => Object.fromEntries(ids.map((key) => [key, huge]))
    });
    const result = await readContext(api, { ids: [id(3)], maxChars: 100_000, sectionChars: 50_000 });
    expect(result.contexts[0].truncatedBy).toBe("section-chars");
    expect(result.warnings[0]?.code).toBe("SECTION_CHARS_CAPPED");
    expect(result.warnings[0]?.message).toContain("doc export-md");
  });
});
