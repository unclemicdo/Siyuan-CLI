import { afterEach, describe, expect, it, vi } from "vitest";
import type { AxiosResponse } from "axios";
import { createCli } from "../../src/cli.js";
import { SiyuanClient } from "../../src/core/client.js";
import type { SearchApi } from "../../src/commands/search.js";

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

function parseWritten(write: ReturnType<typeof vi.fn>, call = 0): unknown {
  const raw = write.mock.calls[call]?.[0];
  expect(typeof raw).toBe("string");
  return JSON.parse(String(raw));
}

describe("search block command", () => {
  it("passes keyword search options through the api", async () => {
    const write = vi.fn(() => true);
    const fullTextSearchBlock = vi.fn(
      async () => ({ blocks: [], matchedBlockCount: 0 })
    );
    const cli = createCli({
      searchApi: { fullTextSearchBlock },
      write
    });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "search",
      "block",
      "--query",
      "会议记录",
      "--notebook",
      "nb-1",
      "--types",
      "document,heading",
      "--group-by",
      "doc",
      "--order-by",
      "3",
      "--search-hpath",
      "--page",
      "2",
      "--page-size",
      "5",
      "--json"
    ]);

    expect(fullTextSearchBlock).toHaveBeenCalledWith({
      query: "会议记录",
      method: 0,
      notebook: "nb-1",
      types: { document: true, heading: true },
      groupBy: 1,
      orderBy: 3,
      searchHPath: true,
      page: 2,
      pageSize: 5
    });
    const payload = parseWritten(write) as { ok: boolean; command: string };
    expect(payload.ok).toBe(true);
    expect(payload.command).toBe("search.block");
  });

  it("runs a regex search without extra filters", async () => {
    const write = vi.fn(() => true);
    const fullTextSearchBlock = vi.fn(async () => ({ blocks: [] }));
    const cli = createCli({
      searchApi: { fullTextSearchBlock },
      write
    });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "search",
      "block",
      "--query",
      "会议.*",
      "--method",
      "regex",
      "--json"
    ]);

    expect(fullTextSearchBlock).toHaveBeenCalledWith(
      expect.objectContaining({ query: "会议.*", method: 3 })
    );
  });

  it("runs a sql search with a SELECT statement", async () => {
    const write = vi.fn(() => true);
    const fullTextSearchBlock = vi.fn(async () => ({ blocks: [] }));
    const cli = createCli({
      searchApi: { fullTextSearchBlock },
      write
    });
    cli.exitOverride();

    await cli.parseAsync([
      "node",
      "sy",
      "search",
      "block",
      "--query",
      "SELECT * FROM blocks WHERE content LIKE '%会议%'",
      "--method",
      "sql",
      "--json"
    ]);

    expect(fullTextSearchBlock).toHaveBeenCalledWith(
      expect.objectContaining({ method: 2 })
    );
  });

  it("projects compact agent-friendly fields when --compact is passed and preserves full payload by default", async () => {
    const rawResponse = {
      matchedBlockCount: 2,
      matchedRootCount: 1,
      pageCount: 1,
      blocks: [
        {
          id: "b1",
          box: "nb-1",
          rootID: "r1",
          hPath: "/Notes/Alpha",
          type: "NodeDocument",
          content: "Alpha",
          updated: "20261210100000",
          created: "20261001100000",
          tag: "#proj#",
          alias: "",
          memo: "important",
          ial: '{: id="b1"}',
          fcontent: "extra",
          riffCardID: "",
          children: [
            {
              id: "b2",
              box: "nb-1",
              rootID: "r1",
              hPath: "/Notes/Alpha",
              type: "NodeParagraph",
              content: "Child hit",
              updated: "20261210100000",
              ial: '{: id="b2"}'
            }
          ]
        }
      ]
    };
    const write = vi.fn(() => true);
    const fullTextSearchBlock = vi.fn(async () => rawResponse);
    const cli = createCli({ searchApi: { fullTextSearchBlock }, write });
    cli.exitOverride();

    await cli.parseAsync(["node", "sy", "search", "block", "--query", "Alpha", "--compact", "--json"]);
    const compactPayload = parseWritten(write, 0) as { data: Record<string, unknown> };
    expect(compactPayload.data).toEqual({
      matchedBlockCount: 2,
      matchedRootCount: 1,
      pageCount: 1,
      blocks: [
        {
          id: "b1",
          box: "nb-1",
          rootID: "r1",
          hPath: "/Notes/Alpha",
          type: "NodeDocument",
          content: "Alpha",
          updated: "20261210100000",
          created: "20261001100000",
          tag: "#proj#",
          memo: "important",
          children: [
            {
              id: "b2",
              box: "nb-1",
              rootID: "r1",
              hPath: "/Notes/Alpha",
              type: "NodeParagraph",
              content: "Child hit",
              updated: "20261210100000"
            }
          ]
        }
      ]
    });

    await cli.parseAsync(["node", "sy", "search", "block", "--query", "Alpha", "--json"]);
    const fullPayload = parseWritten(write, 1) as { data: typeof rawResponse };
    expect(fullPayload.data.blocks[0]).toHaveProperty("ial", '{: id="b1"}');
  });

  it.each([
    {
      label: "empty query",
      argv: ["--query", "  "],
      code: "VALIDATION_INVALID_OPTION",
      message: "--query must be a non-empty string"
    },
    {
      label: "invalid method",
      argv: ["--query", "x", "--method", "semantic"],
      code: "VALIDATION_INVALID_OPTION",
      message: "--method must be one of: keyword, query, sql, regex"
    },
    {
      label: "invalid regex",
      argv: ["--query", "(unclosed", "--method", "regex"],
      code: "VALIDATION_INVALID_OPTION",
      message: "--query is not a valid regular expression"
    },
    {
      label: "non-SELECT sql",
      argv: ["--query", "DELETE FROM blocks", "--method", "sql"],
      code: "VALIDATION_INVALID_OPTION",
      message: "--method sql query must be a single SELECT statement"
    },
    {
      label: "unknown block type",
      argv: ["--query", "x", "--types", "document,bogus"],
      code: "VALIDATION_INVALID_OPTION",
      message: 'unknown block type "bogus"'
    },
    {
      label: "unsupported group-by",
      argv: ["--query", "x", "--group-by", "root"],
      code: "VALIDATION_INVALID_OPTION",
      message: "--group-by only supports: doc"
    },
    {
      label: "order-by out of range",
      argv: ["--query", "x", "--order-by", "9"],
      code: "VALIDATION_INVALID_OPTION",
      message: "--order-by must be an integer between 0 and 4"
    },
    {
      label: "page below one",
      argv: ["--query", "x", "--page", "0"],
      code: "VALIDATION_INVALID_OPTION",
      message: "--page must be an integer >= 1"
    }
  ])(
    "rejects $label with a structured validation error",
    async ({ argv, code, message }) => {
      const write = vi.fn(() => true);
      const fullTextSearchBlock = vi.fn(async () => ({ blocks: [] }));
      const cli = createCli({
        searchApi: { fullTextSearchBlock },
        write
      });
      cli.exitOverride();

      await cli.parseAsync(["node", "sy", "search", "block", ...argv, "--json"]);

      expect(process.exitCode).toBe(1);
      expect(fullTextSearchBlock).not.toHaveBeenCalled();
      const payload = parseWritten(write) as {
        ok: boolean;
        error: { code: string; message: string };
      };
      expect(payload.ok).toBe(false);
      expect(payload.error.code).toBe(code);
      expect(payload.error.message).toContain(message);
    }
  );
});

describe("siyuan client search operations", () => {
  it("posts search payloads to official kernel endpoints", async () => {
    const post = vi.fn(async (_endpoint: string, _body: unknown) => {
      const response: AxiosResponse<{
        code: number;
        msg: string;
        data: { ok: boolean };
      }> = {
        data: { code: 0, msg: "ok", data: { ok: true } },
        status: 200,
        statusText: "OK",
        headers: {},
        config: { headers: {} }
      };
      return response;
    });
    const client = new SiyuanClient({ post } as never);

    await client.fullTextSearchBlock({
      query: "富士山",
      method: 0,
      notebook: "nb-1",
      types: { document: true },
      groupBy: 1,
      orderBy: 2,
      searchHPath: true,
      page: 2,
      pageSize: 5
    });
    await client.fullTextSearchBlock({
      query: "SELECT * FROM blocks LIMIT 1",
      method: 2,
      page: 1,
      pageSize: 10
    });
    await client.semanticSearchBlock({
      query: "富士山",
      notebook: "nb-1",
      types: { document: true },
      groupBy: 1,
      page: 1,
      pageSize: 10
    });

    expect(post).toHaveBeenNthCalledWith(1, "/api/search/fullTextSearchBlock", {
      query: "富士山",
      method: 0,
      page: 2,
      pageSize: 5,
      paths: ["nb-1"],
      types: { document: true },
      groupBy: 1,
      orderBy: 2,
      searchHPath: true
    });
    expect(post).toHaveBeenNthCalledWith(2, "/api/search/fullTextSearchBlock", {
      query: "SELECT * FROM blocks LIMIT 1",
      method: 2,
      page: 1,
      pageSize: 10
    });
    expect(post).toHaveBeenNthCalledWith(3, "/api/search/semanticSearchBlock", {
      query: "富士山",
      page: 1,
      pageSize: 10,
      paths: ["nb-1"],
      types: { document: true },
      groupBy: 1
    });
  });
});
