"use strict";

const vscode = require("vscode");
const path = require("path");
const { spawn } = require("child_process");

const DEFAULT_TIMEOUT_MS = 120000;
const activeProcs = new Set();

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  if (process.platform === "win32") {
    try {
      spawn("taskkill", ["/T", "/F", "/PID", String(proc.pid)], {
        windowsHide: true,
        stdio: "ignore",
      });
    } catch (_) {}
  } else {
    try {
      proc.kill("SIGKILL");
    } catch (_) {}
  }
}

function killActiveTerminals() {
  for (const proc of activeProcs) killProcessTree(proc);
  activeProcs.clear();
}

async function handleTool(toolName, args) {
  const cwd = args.cwd
    ? path.isAbsolute(args.cwd)
      ? args.cwd
      : path.join(
          vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || ".",
          args.cwd,
        )
    : vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || process.cwd();
  const timeoutMs = Number.isInteger(args.timeout_ms) && args.timeout_ms > 0
    ? args.timeout_ms
    : DEFAULT_TIMEOUT_MS;
  return new Promise((resolve) => {
    const proc = spawn(args.command, [], { cwd, shell: true });
    activeProcs.add(proc);
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;
    const finish = (payload) => {
      if (settled) return;
      settled = true;
      if (timer && typeof clearTimeout === "function") clearTimeout(timer);
      activeProcs.delete(proc);
      resolve(payload);
    };
    const timer = typeof setTimeout === "function"
      ? setTimeout(() => {
          timedOut = true;
          killProcessTree(proc);
        }, timeoutMs)
      : null;
    proc.stdout?.on("data", (d) => (stdout += d.toString()));
    proc.stderr?.on("data", (d) => (stderr += d.toString()));
    proc.on("close", (code) => {
      const combined = [stdout, stderr ? "STDERR:\n" + stderr : ""]
        .filter(Boolean)
        .join("\n")
        .trim();
      const prefix = timedOut
        ? `[exit -1]\nCommand timed out after ${timeoutMs}ms (terminated).\n`
        : code !== 0
          ? `[exit ${code}]\n`
          : "";
      finish({
        content: [
          {
            type: "text",
            text: prefix + (combined || (timedOut ? "" : "(no output)")),
          },
        ],
      });
    });
    proc.on("error", (e) =>
      finish({ isError: true, content: [{ type: "text", text: e.message }] }),
    );
  });
}

handleTool.killActiveTerminals = killActiveTerminals;
module.exports = handleTool;
