#!/usr/bin/env node
import { createCli } from "./cli.js";
import { SiyuanCliError } from "./core/errors.js";
import { Command, CommanderError } from "commander";
import { formatFailure } from "./core/output.js";

const json = process.argv.includes("--json");
try {
  const cli = createCli();
  if (json) {
    const configure = (command: Command) => {
      command.configureOutput({ writeErr: () => {} }).exitOverride();
      command.commands.forEach(configure);
    };
    configure(cli);
  }
  await cli.parseAsync(process.argv);
} catch (error) {
  if (error instanceof CommanderError && error.exitCode === 0) {
    // --help / --version retain their normal output and successful exit code.
  } else if (json) {
    const cliError = error instanceof SiyuanCliError ? error : new SiyuanCliError(
      error instanceof CommanderError ? "VALIDATION_INVALID_OPTION" : "INTERNAL_ERROR",
      error instanceof Error ? error.message : "Unexpected error"
    );
    process.stdout.write(`${JSON.stringify(formatFailure("cli", cliError))}\n`);
    process.exitCode = 1;
  } else if (error instanceof SiyuanCliError) {
    process.stderr.write(`${error.code}: ${error.message}\n`);
    process.exitCode = 1;
  } else if (error instanceof Error) {
    process.stderr.write(`INTERNAL_ERROR: ${error.message}\n`);
    process.exitCode = 1;
  } else {
    process.stderr.write("INTERNAL_ERROR: Unexpected error\n");
    process.exitCode = 1;
  }
}
