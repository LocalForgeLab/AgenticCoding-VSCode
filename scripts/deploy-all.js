"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execSync } = require("node:child_process");

const PROJECT_ROOT = path.resolve(__dirname, "..");
const TARGET_EXTENSIONS = [
  path.join(
    process.env.USERPROFILE || os.homedir(),
    ".vscode/extensions/plain-local.agentic-coding-local-chat-0.0.2",
  ),
  path.join(
    process.env.USERPROFILE || os.homedir(),
    ".antigravity-ide/extensions/plain-local.agentic-coding-local-chat-0.0.2",
  ),
];

const SYNC_ENTRIES = [
  "package.json",
  "README.md",
  "모델 포트",
  "media",
  "src",
  "mcp-servers",
];

function copyEntry(source, destination) {
  const stat = fs.statSync(source);
  if (stat.isDirectory()) {
    fs.mkdirSync(destination, { recursive: true });
    for (const child of fs.readdirSync(source)) {
      copyEntry(path.join(source, child), path.join(destination, child));
    }
  } else {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
  }
}

function cleanObsoleteFiles(targetDir) {
  for (const entry of fs.readdirSync(targetDir, { withFileTypes: true })) {
    const skipNames = [
      "node_modules",
      ".claude",
      ".vscode",
      ".vsixmanifest",
    ];
    if (skipNames.includes(entry.name)) continue;
    const fullPath = path.join(targetDir, entry.name);
    fs.rmSync(fullPath, { recursive: true, force: true });
  }
}

function syncToTarget(targetDir) {
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  cleanObsoleteFiles(targetDir);
  for (const entry of SYNC_ENTRIES) {
    const src = path.join(PROJECT_ROOT, entry);
    const dest = path.join(targetDir, entry);
    if (fs.existsSync(src)) copyEntry(src, dest);
  }
  console.log("Synchronized to:", targetDir);
}

function packageVsix() {
  console.log("Packaging VSIX...");
  execSync(
    "npx --yes @vscode/vsce package " +
      "--allow-missing-repository --skip-license",
    { cwd: PROJECT_ROOT, stdio: "inherit" },
  );
  console.log("VSIX packaging complete.");
}

function main() {
  console.log("Starting full deployment and synchronization...");
  for (const target of TARGET_EXTENSIONS) {
    syncToTarget(target);
  }
  packageVsix();
  console.log("All deployments and VSIX package completed successfully.");
}

main();
