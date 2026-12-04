import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { createHttpClient } from "../../src/core/http.js";
import { SiyuanClient } from "../../src/core/client.js";
import { searchWorkflow } from "../../src/workflows/search.js";
describe("search HTTP cancellation", () => {
  it("cancels real stalled semantic and statistics sockets and keeps keyword results", async () => {
    const cancelled = new Set<string>();
    const server = createServer((req, res) => {
      if (req.url === "/api/search/fullTextSearchBlock") {
        res.end(JSON.stringify({ code: 0, msg: "", data: { blocks: [{ id: "keyword-hit" }] } }));
      } else {
        res.on("close", () => { if (!res.writableEnded) cancelled.add(req.url!); });
      }
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    try {
      const client = new SiyuanClient(createHttpClient({ baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, token: "test-only", timeout: 5000 }));
      const result = await searchWorkflow({
        getEmbeddingStat: signal => client.getEmbeddingStat(signal),
        semanticSearchBlock: input => client.semanticSearchBlock(input),
        fullTextSearchBlock: input => client.fullTextSearchBlock(input)
      }, { query: "test", pageSize: 10, semanticTimeoutMs: 60, statTimeoutMs: 40 });
      expect(result.status).toBe("degraded");
      expect(result.results.map(b => b.id)).toEqual(["keyword-hit"]);
      expect(result.engines.semantic.error?.code).toBe("SEMANTIC_ENGINE_TIMEOUT");
      await vi.waitFor(() => {
        expect(cancelled.has("/api/search/semanticSearchBlock")).toBe(true);
        expect(cancelled.has("/api/ai/embeddingStat")).toBe(true);
      }, { timeout: 500, interval: 10 });
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
