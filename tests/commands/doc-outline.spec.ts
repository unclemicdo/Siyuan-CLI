import { afterEach, describe, expect, it, vi } from "vitest";
import type { AxiosResponse } from "axios";
import { createCli } from "../../src/cli.js";
import { SiyuanClient } from "../../src/core/client.js";
import { normalizeDocOutline } from "../../src/utils/outline.js";

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

function parseWritten(write: ReturnType<typeof vi.fn>, call = 0): unknown {
  const raw = write.mock.calls[call]?.[0];
  expect(typeof raw).toBe("string");
  return JSON.parse(String(raw));
}

describe("doc outline normalization and command", () => {
  it("normalizes SiYuan asymmetric outline tree (top blocks + nested children) and cleans HTML", () => {
    const raw = [
      {
        id: "h1-id",
        type: "outline",
        subType: "h1",
        depth: 0,
        name: '1)&nbsp;\u200b<span data-type="code">docs/README</span>',
        blocks: [
          {
            id: "h2-id",
            type: "NodeHeading",
            subType: "h2",
            depth: 1,
            name: "",
            content: "2.1&nbsp;Project Database",
            ial: '{: id="h2-id"}',
            children: [
              {
                id: "h3-id",
                type: "NodeHeading",
                subType: "h3",
                depth: 2,
                name: "",
                content: "Field Definitions &amp; Rules"
              }
            ]
          }
        ]
      }
    ];

    expect(normalizeDocOutline("doc-1", raw)).toEqual({
      id: "doc-1",
      headingCount: 3,
      totalHeadingCount: 3,
      truncated: false,
      headings: [
        {
          id: "h1-id",
          subType: "h1",
          depth: 0,
          text: "1) docs/README",
          children: [
            {
              id: "h2-id",
              subType: "h2",
              depth: 1,
              text: "2.1 Project Database",
              children: [
                {
                  id: "h3-id",
                  subType: "h3",
                  depth: 2,
                  text: "Field Definitions & Rules"
                }
              ]
            }
          ]
        }
      ]
    });

    const shallow = normalizeDocOutline("doc-1", raw, 2);
    expect(shallow.headingCount).toBe(2);
    expect(shallow.totalHeadingCount).toBe(3);
    expect(shallow.truncated).toBe(true);
    expect(shallow.headings[0]?.children?.[0]).not.toHaveProperty("children");
  });

  it("normalizes null outline for documents without headings to an empty list", () => {
    expect(normalizeDocOutline("doc-no-headings", null)).toEqual({
      id: "doc-no-headings",
      headingCount: 0,
      totalHeadingCount: 0,
      truncated: false,
      headings: []
    });
  });

  it("wires doc outline CLI options and validates --max-depth", async () => {
    const write = vi.fn(() => true);
    const outline = vi.fn(async (id: string, options?: { maxDepth?: number }) => ({
      id,
      headingCount: 1,
      totalHeadingCount: 2,
      truncated: Boolean(options?.maxDepth),
      headings: [{ id: "h1", subType: "h1", depth: 0, text: "Intro" }]
    }));
    const cli = createCli({ docApi: { outline }, write });
    cli.exitOverride();

    await cli.parseAsync(["node", "sy", "doc", "outline", "--id", "doc-1", "--max-depth", "2", "--json"]);
    expect(outline).toHaveBeenCalledWith("doc-1", { maxDepth: 2 });
    expect(parseWritten(write, 0)).toMatchObject({
      ok: true,
      command: "doc.outline",
      data: { id: "doc-1", headingCount: 1 }
    });

    await cli.parseAsync(["node", "sy", "doc", "outline", "--id", "doc-1", "--max-depth", "0", "--json"]);
    expect(process.exitCode).toBe(1);
    expect(parseWritten(write, 1)).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_INVALID_OPTION" }
    });
  });

  it("posts /api/outline/getDocOutline from SiyuanClient", async () => {
    const post = vi.fn(async () => {
      const response: AxiosResponse<{ code: number; msg: string; data: unknown }> = {
        data: { code: 0, msg: "ok", data: [] },
        status: 200,
        statusText: "OK",
        headers: {},
        config: { headers: {} }
      };
      return response;
    });
    const client = new SiyuanClient({ post } as never);
    await client.getDocOutline("20260101000000-0000001");
    expect(post).toHaveBeenCalledWith("/api/outline/getDocOutline", {
      id: "20260101000000-0000001"
    });
  });
});
