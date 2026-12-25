#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdtempSync, mkdirSync, readFileSync, readdirSync,
    realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { once } from "node:events";

const script = fileURLToPath(import.meta.url);
const api = dirname(dirname(script));
const read = path => readFileSync(path, "utf8").trim();
const uid = process.getuid?.();
const run = (cmd, args) => execFileSync(cmd, args, {
    // Also isolate emergency cleanup in the parent from PGHOSTADDR, PGSERVICE and .pgpass.
    env: { PATH: process.env.PATH, LC_ALL: "C", HOME: "/nonexistent", PGCONNECT_TIMEOUT: "3" },
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000
}).trim();

function requireSafe(ok, message) {
    if (!ok) throw new Error(message);
}

function privateDir(path) {
    const stat = lstatSync(path);
    requireSafe(stat.isDirectory() && stat.uid === uid && !(stat.mode & 0o077)
        && realpathSync(path) === path, "Unsafe PostgreSQL directory: " + path);
}

function clusterId(data) {
    const id = run("pg_controldata", [data]).match(/^Database system identifier:\s+(\d+)$/m)?.[1];
    requireSafe(id, "Cannot identify cluster " + data);
    return id;
}

// Check the running process against the private cluster before trusting its socket or stopping it.
function verify(data, id) {
    privateDir(data);
    const [pid, path, , port, socket, listen] = read(join(data, "postmaster.pid")).split("\n");
    requireSafe(path === data && socket === dirname(data) && !listen && port === "5432"
        && /^[1-9]\d*$/.test(pid) && lstatSync("/proc/" + pid).uid === uid
        && realpathSync("/proc/" + pid + "/cwd") === data && clusterId(data) === id,
        "Postmaster ownership or configuration mismatch: " + data);
    const sql = "SELECT current_setting('data_directory'),current_database(),current_setting('listen_addresses'),"
        + "inet_server_addr() IS NULL,system_identifier FROM pg_control_system()";
    const result = run("psql", ["-XAtw", "-h", socket, "-p", port, "-U", "postgres", "-d", "postgres", "-c", sql]);
    requireSafe(result === data + "|postgres||t|" + id, "Unexpected PostgreSQL server");
}

// Preloaded only in test processes, including the employee worker. Validate the resolved
// pg configuration, since a fixture can replace DATABASE_URL after startup.
async function guardConnections(root) {
    const { default: pg } = await import("pg");
    const connect = pg.Client.prototype.connect;
    pg.Client.prototype.connect = function (...args) {
        const { host, port, database, user } = this.connectionParameters;
        requireSafe(dirname(host) === join(root, "a") && port === 5432 && database === "postgres"
            && user === "postgres", "Refusing non-fixture PostgreSQL connection");
        privateDir(host);
        const socket = lstatSync(join(host, ".s.PGSQL.5432"));
        requireSafe(socket.isSocket() && socket.uid === uid && String(socket.ino) === read(join(host, ".socket")),
            "Unverified PostgreSQL socket");
        return connect.apply(this, args);
    };
}

function control(root, args) {
    const [, data] = args;
    const dir = dirname(data);
    requireSafe(dirname(dir) === join(root, "a") && basename(data) === "pg", "Outside test workspace");
    privateDir(root);
    privateDir(dir);
    privateDir(data);
    const marker = join(dir, ".owned");
    const start = ["-D", data, "-l", dir + "/log", "-o", "-k '" + dir + "' -c listen_addresses=''", "-w", "start"];
    const stop = ["-D", data, "-m", "fast", "-w", "stop"];
    const matches = expected => JSON.stringify(args) === JSON.stringify(expected);
    const ctl = process.env.REGRESSION_CTL;
    if (matches(start)) {
        requireSafe(!existsSync(join(data, "postmaster.pid")), "Cluster already running");
        const id = clusterId(data);
        writeFileSync(marker, id, { flag: "wx" });
        run(ctl, start);
        verify(data, id);
        writeFileSync(join(dir, ".socket"), String(lstatSync(join(dir, ".s.PGSQL.5432")).ino), { flag: "wx" });
        writeFileSync(join(root, "verified"), id + "\n", { flag: "a" });
    } else {
        requireSafe(matches(stop), "Unsupported pg_ctl arguments");
        verify(data, read(marker));
        run(ctl, stop);
    }
}

// initdb briefly creates its own postmaster.pid. Let fixture subprocesses finish
// before inspecting any remaining server, especially after an interruption.
async function drain(group) {
    for (let attempt = 0; attempt < 150; attempt++) {
        try { process.kill(-group, 0); }
        catch (error) {
            if (error.code === "ESRCH") return;
            throw error;
        }
        await delay(100);
    }
    throw new Error("Test subprocesses still running; preserving workspace");
}

function cleanup(root) {
    privateDir(root);
    const cwd = join(root, "a");
    const entries = existsSync(cwd) ? readdirSync(cwd, { withFileTypes: true }) : [];
    for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const data = join(cwd, entry.name, "pg");
        if (existsSync(join(data, "postmaster.pid"))) {
            control(root, ["-D", data, "-m", "fast", "-w", "stop"]);
        }
    }
    rmSync(root, { recursive: true });
}

async function main() {
    requireSafe(process.platform === "linux" && uid !== 0, "Run as an unprivileged Linux user");
    for (const tool of ["initdb", "pg_ctl", "psql", "pg_controldata"]) {
        try { run(tool, ["--version"]); }
        catch { throw new Error("Missing or unusable PostgreSQL executable: " + tool); }
    }
    const tests = readdirSync(join(api, "test")).filter(name => name.endsWith(".test.js"))
        .sort().map(name => join(api, "test", name));
    requireSafe(tests.length, "No regression entry points found");
    const ctl = process.env.PATH.split(":").map(dir => resolve(dir, "pg_ctl")).find(existsSync);
    process.env.REGRESSION_CTL = ctl;
    // Keep fixture sockets short while preserving ../database/migrations and src/modules/organization-management/employee/worker.js.
    const root = mkdtempSync(resolve(api, "../..") + "/.");
    const cwd = join(root, "a");
    let group;
    try {
        mkdirSync(cwd);
        requireSafe(/^[\w./-]+$/.test(root) && (cwd + "/.notification-test-XXXXXX/.s.PGSQL.5432").length < 108,
            "Use a shorter checkout path without spaces or shell characters");
        symlinkSync(join(api, "src"), join(cwd, "src"));
        symlinkSync(resolve(api, "../database"), join(root, "database"));
        symlinkSync(script, join(root, "pg_ctl"));
        const key = () => randomBytes(32).toString("base64");
        // No inherited app secrets or PostgreSQL defaults. Fixtures select their own private socket.
        const env = {
            PATH: root + ":" + process.env.PATH, REGRESSION_CTL: ctl, LC_ALL: "C",
            NODE_OPTIONS: "--import=" + import.meta.url, REGRESSION_ROOT: root,
            HOME: root, NODE_ENV: "test", DOTENV_CONFIG_PATH: "/dev/null",
            PGHOST: root + "/blocked", PGPORT: "5432", PGCONNECT_TIMEOUT: "3",
            DATABASE_URL: "postgresql:///blocked?host=" + root + "/blocked",
            JWT_SECRET: key(), PERSON_ENCRYPTION_VERSION: "1",
            PERSON_ENCRYPTION_KEY_V1: key(), PERSON_LOOKUP_KEY_V1: key()
        };
        const child = spawn(process.execPath, ["--test", "--test-concurrency=1", "--test-reporter=spec", ...tests],
            { cwd, env, stdio: "inherit", detached: true });
        group = child.pid;
        let interrupted = false;
        for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
            process.on(signal, () => {
                interrupted = true;
                child.kill("SIGTERM");
            });
        }
        const [code] = await once(child, "close");
        if (interrupted) console.error("Regression interrupted; cleaning up owned clusters.");
        process.exitCode = interrupted ? 1 : code ?? 1;
        if (existsSync(join(root, "verified"))) {
            console.log("Verified private clusters:", read(join(root, "verified")).split("\n").length);
        }
    } finally {
        try {
            if (group) await drain(group);
            cleanup(root);
        } catch (error) {
            console.error("Could not safely clean regression workspace:", root);
            throw error;
        }
    }
}

process.umask(0o077);
try {
    if (basename(process.argv[1] ?? "") === "pg_ctl") {
        requireSafe(process.env.REGRESSION_ROOT === dirname(process.argv[1]), "Invalid wrapper invocation");
        control(process.env.REGRESSION_ROOT, process.argv.slice(2));
    } else if (process.argv[1] === script) await main();
    else await guardConnections(process.env.REGRESSION_ROOT);
} catch (error) {
    console.error("Regression error:", error.message);
    process.exit(1);
}
