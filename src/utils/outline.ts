export interface OutlineHeading {
  id: string;
  subType: string;
  depth: number;
  text: string;
  children?: OutlineHeading[];
}

export interface NormalizedDocOutline {
  id: string;
  headingCount: number;
  totalHeadingCount: number;
  truncated: boolean;
  headings: OutlineHeading[];
}

function cleanHeadingText(raw: unknown): string {
  if (typeof raw !== "string") {
    return "";
  }
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[\u200b\u200d\u2060\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function asRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is Record<string, unknown> =>
          item !== null && typeof item === "object" && !Array.isArray(item)
      )
    : [];
}

/**
 * SiYuan 3.8.10 /api/outline/getDocOutline returns an asymmetric tree:
 * - Level 0 nodes have type "outline", heading text in `name`, and children in `blocks`.
 * - Deeper nodes have type "NodeHeading", heading text in `content`, and children in `children`.
 * - Documents without headings return `null`.
 */
export function normalizeDocOutline(
  id: string,
  raw: unknown,
  maxDepth?: number
): NormalizedDocOutline {
  const roots = asRecords(raw);
  let headingCount = 0;
  let totalHeadingCount = 0;
  let truncated = false;

  const visit = (
    nodes: Record<string, unknown>[],
    currentDepth: number
  ): OutlineHeading[] => {
    const result: OutlineHeading[] = [];
    for (const node of nodes) {
      const nodeId = typeof node.id === "string" ? node.id : "";
      if (!nodeId) {
        continue;
      }
      totalHeadingCount += 1;

      const rawChildren = [
        ...asRecords(node.blocks),
        ...asRecords(node.children)
      ];

      if (maxDepth !== undefined && currentDepth >= maxDepth) {
        truncated = true;
        // Count hidden descendants accurately for totalHeadingCount.
        countDescendants(rawChildren);
        continue;
      }

      headingCount += 1;
      const contentText = cleanHeadingText(node.content);
      const nameText = cleanHeadingText(node.name);
      const text = contentText || nameText;
      const subType = typeof node.subType === "string" ? node.subType : "";
      const depth =
        typeof node.depth === "number" && Number.isInteger(node.depth)
          ? node.depth
          : currentDepth;

      const children = visit(rawChildren, currentDepth + 1);
      const entry: OutlineHeading = {
        id: nodeId,
        subType,
        depth,
        text,
        ...(children.length > 0 ? { children } : {})
      };
      result.push(entry);
    }
    return result;
  };

  const countDescendants = (nodes: Record<string, unknown>[]): void => {
    for (const node of nodes) {
      if (typeof node.id !== "string" || !node.id) {
        continue;
      }
      totalHeadingCount += 1;
      countDescendants([...asRecords(node.blocks), ...asRecords(node.children)]);
    }
  };

  const headings = visit(roots, 0);
  return {
    id,
    headingCount,
    totalHeadingCount,
    truncated,
    headings
  };
}
