import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { resolveConfig } from "../../src/core/config.js";
import { createHttpClient } from "../../src/core/http.js";
const servers: Server[] = [];
afterEach(async () => { vi.unstubAllEnvs(); await Promise.all(servers.splice(0).map(server => new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done())))); });
const config = (url: string, env: Record<string, string> = {}) => resolveConfig({ configFilePath: "/nonexistent/sy-test.json", env: { SIYUAN_TOKEN: "synthetic", SIYUAN_BASE_URL: url, ...env } });
async function serve(handler: Parameters<typeof createServer>[0]) {
  const server = createServer(handler); servers.push(server);
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
describe("HTTP security boundaries", () => {
  it.each(["http://remote.invalid", "http://localhost.evil.invalid", "http://0.0.0.0:6806"])("rejects remote plaintext %s", url => {
    expect(() => config(url)).toThrowError(expect.objectContaining({ code: "CONFIG_INSECURE_HTTP" }));
  });
  it.each(["http://127.0.0.1:6806", "http://localhost:6806", "http://[::1]:6806", "https://remote.invalid"])("accepts %s", url => {
    expect(config(url).baseUrl).toBe(url);
  });
  it("requires an explicit trusted tunnel exception for remote HTTP", () => {
    expect(config("http://remote.invalid", { SIYUAN_ALLOW_INSECURE_HTTP: "1" }).baseUrl).toBe("http://remote.invalid");
    expect(() => config("http://remote.invalid", { SIYUAN_ALLOW_INSECURE_HTTP: "true" })).toThrow();
  });
  it.each(["https://user:synthetic@remote.invalid", "https://remote.invalid?key=synthetic", "https://remote.invalid#synthetic"])("rejects URL credentials and hidden state without echoing them", url => {
    try { config(url); throw new Error("accepted"); }
    catch (error) { expect(error).toMatchObject({ code: "CONFIG_INVALID_BASE_URL" }); expect(String(error)).not.toContain("synthetic"); }
  });
  it("does not follow a redirect or send a token to its destination", async () => {
    let reached = false;
    const destination = await serve((_req, res) => { reached = true; res.end("{}"); });
    const origin = await serve((_req, res) => { res.writeHead(307, { Location: destination }); res.end(); });
    const http = createHttpClient(config(origin));
    expect(http.defaults.maxRedirects).toBe(0);
    await expect(http.post("/api/system/version", {})).rejects.toMatchObject({ response: { status: 307 } });
    expect(reached).toBe(false);
  });
  it("caps decompressed responses before parsing JSON", async () => {
    const url = await serve((_req, res) => { res.writeHead(200, { "Content-Encoding": "gzip" }); res.end(gzipSync(Buffer.alloc(2048, 65))); });
    const http = createHttpClient(config(url));
    expect(http.defaults.maxContentLength).toBe(32 * 1024 * 1024);
    http.defaults.maxContentLength = 1024;
    await expect(http.post("/api/system/version", {})).rejects.toMatchObject({ code: "ERR_BAD_RESPONSE" });
  });
});
