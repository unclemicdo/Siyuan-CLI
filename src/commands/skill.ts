import { Command } from "commander";
import { existsSync } from "node:fs";
import { installBundledSkill } from "../services/skill-install.js";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export interface SkillCommandDeps {
  write: (value: string) => boolean;
}

interface InstallOptions {
  targetDir?: string;
  mode?: string;
  force?: boolean;
}

/**
 * Registers `sy skill install`.
 *
 * Works both from an npm-installed package (`dist/commands/skill.js`, skill
 * shipped under `<package>/skills/`) and from the repository working tree
 * (`src/commands/skill.js` under tsx, skill at `<repo>/skills/`).
 */
export function registerSkillCommands(
  program: Command,
  deps: SkillCommandDeps
): void {
  const skill = program
    .command("skill")
    .description("Manage the bundled siyuan-cli agent skill");

  skill
    .command("install")
    .description(
      "Install the bundled siyuan-cli skill into an agent skills directory (~/.claude/skills, ~/.codex/skills, or ~/.agents/skills)"
    )
    .option(
      "--target-dir <dir>",
      "Agent skill root, e.g. ~/.claude/skills, ~/.codex/skills, or ~/.agents/skills"
    )
    .option(
      "--mode <mode>",
      "Install mode: link (symlink, default) or copy",
      "link"
    )
    .option("--force", "Replace an existing installation", false)
    .action(async (options: InstallOptions) => {
      installSkill(options, deps);
    });
}

function installSkill(options: InstallOptions, deps: SkillCommandDeps): void {
  const sourceDir = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    "skills",
    "siyuan-cli"
  );

  const result = installBundledSkill({ sourceDir, targetDir: resolveTargetDir(options.targetDir), mode: options.mode, force: options.force });
  deps.write(`${result.mode} installed: ${result.targetPath} -> ${result.sourceDir}\n`);
}

function resolveTargetDir(explicitTargetDir?: string): string {
  if (explicitTargetDir) {
    return resolve(explicitTargetDir);
  }

  const candidates = [
    join(homedir(), ".claude", "skills"),
    join(homedir(), ".codex", "skills"),
    join(homedir(), ".agents", "skills")
  ];

  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0];
}
