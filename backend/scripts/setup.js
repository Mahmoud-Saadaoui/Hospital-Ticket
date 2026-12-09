#!/usr/bin/env node
// Install-time setup (T25): `npm run setup -- --timezone Africa/Tunis --language fr
//   --clinic-name "..." --admin-username admin --admin-name "..."`
// The admin password comes from SETUP_ADMIN_PASSWORD or a hidden prompt; it is
// never accepted as a flag (it would land in the shell history) and never printed.
const { parseArgs } = require("node:util");
const readline = require("node:readline");
const { safeErrorMetadata } = require("../utils/apiError");

const USAGE = `Usage: npm run setup -- [options]

  --timezone <iana>          Clinic timezone, e.g. Africa/Tunis
  --language <fr|en|ar>      Default language
  --clinic-name <text>       Clinic name
  --admin-username <name>    First admin username
  --admin-name <text>        First admin full name
  --help                     Show this help

The admin password is read from SETUP_ADMIN_PASSWORD, or asked interactively.
Missing options are asked interactively when run in a terminal.
Rerunning after a successful setup changes nothing and prints the current state.`;

const OPTIONS = {
  timezone: { type: "string" },
  language: { type: "string" },
  "clinic-name": { type: "string" },
  "admin-username": { type: "string" },
  "admin-name": { type: "string" },
  mode: { type: "string" },
  help: { type: "boolean" },
};

const FIELDS = [
  { flag: "timezone", key: "timezone", question: "Clinic timezone (e.g. Africa/Tunis): " },
  { flag: "language", key: "language", question: "Default language (fr, en, ar): " },
  { flag: "clinic-name", key: "clinicName", question: "Clinic name: " },
  { flag: "admin-username", key: "adminUsername", question: "Admin username: ", admin: true },
  { flag: "admin-name", key: "adminName", question: "Admin full name: ", admin: true },
];

class CliError extends Error {}

const parseSetupArgs = (argv) => {
  let values;
  try {
    ({ values } = parseArgs({ args: argv, options: OPTIONS, strict: true, allowPositionals: false }));
  } catch (error) {
    throw new CliError(`${error.message}\n\n${USAGE}`);
  }
  if (values.mode !== undefined) {
    // L01: the mode is derived from the number of active specialties.
    throw new CliError(
      "--mode is not accepted: the specialty mode is derived automatically " +
        "(one active specialty = single, more = multi). Create specialties in the admin UI."
    );
  }
  const input = {};
  for (const { flag, key } of FIELDS) {
    if (values[flag] !== undefined) input[key] = values[flag];
  }
  return { help: Boolean(values.help), input };
};

const ask = (question, { hidden = false } = {}) =>
  new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    const write = rl._writeToOutput.bind(rl);
    rl._writeToOutput = (chunk) => {
      if (!muted) write(chunk);
    };
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
    muted = hidden;
  });

const askPassword = async (askFn) => {
  const first = await askFn("Admin password (hidden): ", { hidden: true });
  const second = await askFn("Repeat the admin password: ", { hidden: true });
  if (first !== second) throw new CliError("The two passwords do not match");
  return first;
};

const describeState = (state) =>
  [
    `  Setup completed at: ${state.setupCompletedAt ? new Date(state.setupCompletedAt).toISOString() : "-"}`,
    `  Clinic name:        ${state.clinicName || "-"}`,
    `  Timezone:           ${state.timezone || "-"}`,
    `  Default language:   ${state.defaultLanguage || "-"}`,
    `  Specialty mode:     ${state.specialtyMode || "-"} (derived from active specialties)`,
    `  Admins:             ${state.admins.map((a) => `${a.username}${a.isActive ? "" : " (inactive)"}`).join(", ") || "-"}`,
  ].join("\n");

/**
 * Testable entry point: no process.exit, no direct DB connection.
 * `interactive` enables prompts for missing values and the password.
 */
const runCli = async ({
  argv = [],
  env = {},
  interactive = false,
  askFn = ask,
  log = console.log,
} = {}) => {
  // Loaded lazily so `--help` works without the models.
  const { getSetupState, runSetup } = require("../services/setupService");
  const { help, input } = parseSetupArgs(argv);
  if (help) {
    log(USAGE);
    return { status: "help" };
  }

  const before = await getSetupState();
  if (before.completed) {
    log(`Setup was already completed. Nothing changed.\n${describeState(before)}`);
    return { status: "already_completed", state: before };
  }

  const needsAdmin = before.admins.length === 0;
  const missing = FIELDS.filter(({ key, admin }) => input[key] === undefined && (needsAdmin || !admin));
  if (missing.length > 0) {
    if (!interactive) {
      throw new CliError(`Missing options: ${missing.map(({ flag }) => `--${flag}`).join(", ")}\n\n${USAGE}`);
    }
    for (const { key, question } of missing) input[key] = await askFn(question);
  }
  if (needsAdmin) {
    if (env.SETUP_ADMIN_PASSWORD) input.adminPassword = env.SETUP_ADMIN_PASSWORD;
    else if (interactive) input.adminPassword = await askPassword(askFn);
    else throw new CliError("Set SETUP_ADMIN_PASSWORD or run in a terminal to type the admin password");
  } else {
    log("An admin already exists: no admin will be created.");
  }

  const result = await runSetup(input);
  if (result.status === "already_completed") {
    log(`Setup was already completed. Nothing changed.\n${describeState(result.state)}`);
  } else {
    log(
      `Setup completed${result.adminCreated ? `; admin "${input.adminUsername.trim().toLowerCase()}" created` : ""}.\n` +
        describeState(result.state)
    );
  }
  return result;
};

const main = async () => {
  require("dotenv").config();
  const mongoose = require("mongoose");
  try {
    // Fail fast on bad flags before connecting.
    if (parseSetupArgs(process.argv.slice(2)).help) {
      console.log(USAGE);
      return 0;
    }
    if (!process.env.DATABASE_URI) throw new CliError("DATABASE_URI is required");
    await mongoose.connect(process.env.DATABASE_URI);
    await runCli({
      argv: process.argv.slice(2),
      env: process.env,
      interactive: Boolean(process.stdin.isTTY),
    });
    return 0;
  } catch (error) {
    // Our own errors (CliError, or an UPPER_SNAKE string code) carry safe messages.
    // Anything else (driver, network) is reduced to name and code: no URI, no values.
    if (error instanceof CliError) console.error(`Setup failed. ${error.message}`);
    else if (typeof error.code === "string") console.error(`Setup failed. ${error.code}: ${error.message}`);
    else console.error("Setup failed.", safeErrorMetadata(error));
    return 1;
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
};

if (require.main === module) {
  main().then((code) => process.exit(code));
}

module.exports = { CliError, USAGE, parseSetupArgs, runCli };
