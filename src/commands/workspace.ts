import { Command } from "commander";
import { z } from "zod";
import { SiyuanCliError } from "../core/errors.js";
import { formatFailure, formatSuccess } from "../core/output.js";

export interface WorkspaceApi {
  info: () => Promise<unknown>;
  list: () => Promise<unknown>;
}

export interface WorkspaceCommandDeps {
  workspaceApi: WorkspaceApi;
  write: (value: string) => boolean;
}

const infoSchema = z.object({ workspaceDir: z.string().min(1), siyuanVer: z.string().min(1) });
const listSchema = z.array(z.object({ path: z.string().min(1), closed: z.boolean() }));

export function registerWorkspaceCommands(program: Command, deps: WorkspaceCommandDeps): void {
  const workspace = program.command("workspace").description("Read current workspace identity and registered paths; no workspace mutations");
  for (const name of ["info", "list"] as const) {
    workspace.command(name)
      .description(name === "info" ? "Identify the workspace currently served by this kernel" : "List workspace paths registered on the kernel host")
      .option("--json")
      .action(async (options: { json?: boolean }) => {
        const command = `workspace.${name}`;
        try {
          const started = Date.now();
          const raw = await deps.workspaceApi[name]();
          // Some kernels serialize an empty registered-path list as null.
          const parsed = name === "info" ? infoSchema.safeParse(raw) : listSchema.safeParse(raw === null ? [] : raw);
          if (!parsed.success) throw new SiyuanCliError("API_INVALID_RESPONSE", `Invalid ${command} response`);
          const payload = formatSuccess(command, parsed.data, Date.now() - started);
          deps.write(`${JSON.stringify(options.json ? payload : payload.data)}\n`);
        } catch (error) {
          if (!options.json) throw error;
          const failure = error instanceof SiyuanCliError ? error : new SiyuanCliError("INTERNAL_ERROR", error instanceof Error ? error.message : "Unexpected error");
          deps.write(`${JSON.stringify(formatFailure(command, failure))}\n`);
          process.exitCode = 1;
        }
      });
  }
}
