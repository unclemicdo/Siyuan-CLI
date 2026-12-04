import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

// Explicit opt-in; the CLI resolves environment OR profile configuration itself.
const runLive = process.env.SIYUAN_LIVE_TESTS === "1";

const runCli = (...args: string[]) =>
  spawnSync(process.execPath, ["--import", "tsx", "src/index.ts", ...args], {
    cwd: process.cwd(),
    env: process.env,
    encoding: "utf8"
  });

const parseJsonPayload = (stdout: string) =>
  JSON.parse(stdout) as {
    ok: boolean;
    command: string;
    data?: unknown;
  };

describe("full e2e", () => {
  it.skipIf(!runLive)(
    "runs a live system version smoke",
    () => {
      const result = runCli("system", "version", "--json");

      expect(result.status).toBe(0);
      const payload = parseJsonPayload(result.stdout) as {
        ok: boolean;
        command: string;
        data?: unknown;
      };

      expect(payload.ok).toBe(true);
      expect(payload.command).toBe("system.version");
      expect(typeof payload.data).toBe("string");
    }
  );

  it.skipIf(!runLive)("runs a live notebook list smoke", () => {
    const result = runCli("notebook", "list", "--json");

    expect(result.status).toBe(0);
    const payload = parseJsonPayload(result.stdout);

    expect(payload.ok).toBe(true);
    expect(payload.command).toBe("notebook.list");
    expect(payload.data).toBeDefined();
  });

});
