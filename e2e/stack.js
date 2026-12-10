// Throwaway local stack for the smoke test (T52): a one-node MongoDB replica
// set (mongodb-memory-server from backend/), the SMTP sink, the backend in
// production mode, and the built frontend behind `vite preview` (which
// proxies /api like the reverse proxy does). It never reads backend/.env:
// every process gets a clean environment and runs from a temp directory.
//
// Docker is owned by the product owner (T49), so this does not assume a
// container layout. To test a deployed stack instead, set E2E_BASE_URL (see
// global-setup.js).
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { createRequire } = require("node:module");
const { startSmtpSink } = require("./smtp-sink");

const REPO_DIR = path.resolve(__dirname, "..");
const BACKEND_DIR = path.join(REPO_DIR, "backend");
const FRONTEND_DIR = path.join(REPO_DIR, "frontend");
const LOG_DIR = path.join(__dirname, "test-results", "stack-logs");

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

// An Etc/GMT zone where it is about 10:00 now, so "today" has slots left for
// the check-in whatever time the test runs. Etc/GMT signs are inverted.
const morningTimeZone = (now = new Date()) => {
  let offset = 10 - now.getUTCHours();
  if (offset > 14) offset -= 24;
  if (offset < -12) offset += 24;
  if (offset === 0) return "Etc/GMT";
  return `Etc/GMT${offset > 0 ? "-" : "+"}${Math.abs(offset)}`;
};

const strongPassword = () => `E2e-${crypto.randomBytes(12).toString("base64url")}9!`;

const waitFor = async (check, { timeoutMs = 60000, intervalMs = 300, label }) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (await check()) return;
    } catch {
      // Not ready yet.
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(`timed out waiting for ${label}`);
};

const startLocalStack = async () => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-stack-"));
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const children = [];
  const stoppers = [];

  const run = (name, args, { env, cwd = work, wait = true }) => {
    const log = fs.openSync(path.join(LOG_DIR, `${name}.log`), "w");
    const child = spawn(process.execPath, args, { cwd, env, stdio: ["ignore", log, log] });
    fs.closeSync(log);
    if (!wait) {
      children.push(child);
      return child;
    }
    return new Promise((resolve, reject) => {
      child.once("error", reject);
      child.once("exit", (code) =>
        code === 0 ? resolve() : reject(new Error(`${name} exited with ${code}; see ${LOG_DIR}/${name}.log`))
      );
    });
  };

  const stop = async () => {
    for (const child of children.reverse()) {
      if (child.exitCode === null) {
        child.kill("SIGTERM");
        await new Promise((resolve) => {
          const timer = setTimeout(() => {
            child.kill("SIGKILL");
            resolve();
          }, 5000);
          child.once("exit", () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
    }
    for (const stopper of stoppers.reverse()) await stopper().catch(() => {});
    fs.rmSync(work, { recursive: true, force: true });
  };

  try {
    const backendRequire = createRequire(path.join(BACKEND_DIR, "package.json"));
    const { MongoMemoryReplSet } = backendRequire("mongodb-memory-server");
    const systemBinary =
      process.env.MONGOMS_SYSTEM_BINARY ||
      (fs.existsSync("/usr/bin/mongod") ? "/usr/bin/mongod" : undefined);
    const replSet = await MongoMemoryReplSet.create({
      ...(systemBinary ? { binary: { systemBinary } } : {}),
      replSet: { count: 1 },
    });
    stoppers.push(() => replSet.stop());
    const databaseUri = replSet.getUri("clinic");

    const sink = await startSmtpSink();
    stoppers.push(() => sink.stop());

    const backendPort = await freePort();
    const frontendPort = await freePort();
    const baseURL = `http://localhost:${frontendPort}`;
    const admin = { username: "e2e-admin", password: strongPassword() };

    const backendEnv = {
      PATH: process.env.PATH,
      HOME: work,
      NODE_ENV: "production",
      LOG_LEVEL: "info",
      RUN_JOBS: "false",
      PORT: String(backendPort),
      APP_ORIGIN: baseURL,
      DATABASE_URI: databaseUri,
      ACCESS_TOKEN_SECRET: crypto.randomBytes(48).toString("hex"),
      EMAIL_HOST: "127.0.0.1",
      EMAIL_PORT: String(sink.smtpPort),
      EMAIL_SECURE: "false",
      EMAIL_USER: "e2e",
      EMAIL_PASSWORD: "e2e",
      EMAIL_FROM: "clinic@e2e.test",
    };

    await run("migrate", [path.join(BACKEND_DIR, "migrations", "runner.js")], { env: backendEnv });
    await run(
      "setup",
      [
        path.join(BACKEND_DIR, "scripts", "setup.js"),
        "--timezone", morningTimeZone(),
        "--language", "en",
        "--clinic-name", "E2E Clinic",
        "--admin-username", admin.username,
        "--admin-name", "E2E Admin",
      ],
      { env: { ...backendEnv, SETUP_ADMIN_PASSWORD: admin.password } }
    );

    run("backend", [path.join(BACKEND_DIR, "server.js")], { env: backendEnv, wait: false });
    await waitFor(
      async () => (await fetch(`http://127.0.0.1:${backendPort}/health/ready`)).ok,
      { label: "backend /health/ready" }
    );

    const vite = path.join(FRONTEND_DIR, "node_modules", "vite", "bin", "vite.js");
    const dist = path.join(work, "dist");
    const frontendEnv = {
      PATH: process.env.PATH,
      HOME: work,
      API_PROXY_TARGET: `http://127.0.0.1:${backendPort}`,
    };
    await run("frontend-build", [vite, "build", "--outDir", dist, "--emptyOutDir"], {
      env: { ...frontendEnv, NODE_ENV: "production" },
      cwd: FRONTEND_DIR,
    });
    run(
      "frontend",
      [vite, "preview", "--outDir", dist, "--host", "localhost", "--port", String(frontendPort), "--strictPort"],
      { env: frontendEnv, cwd: FRONTEND_DIR, wait: false }
    );
    await waitFor(async () => (await fetch(`${baseURL}/api/health/ready`)).ok, {
      label: "frontend proxy to /api/health/ready",
    });

    return {
      baseURL,
      mailURL: `http://127.0.0.1:${sink.httpPort}`,
      admin,
      stop,
    };
  } catch (error) {
    await stop();
    throw error;
  }
};

module.exports = { startLocalStack, morningTimeZone };
