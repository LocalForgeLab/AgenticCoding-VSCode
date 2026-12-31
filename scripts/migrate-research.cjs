"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const assert = require("node:assert/strict");

const source = path.resolve(__dirname, "..");
const target = path.resolve(
  source,
  "../hermes-agent-main/gui/research_workspace",
);
const installed = path.join(
  process.env.USERPROFILE,
  ".vscode/extensions/plain-local.agentic-coding-local-chat-0.0.1",
);
const installedFiles = [
  "src",
  "media",
  "mcp-servers",
  "_archive",
  "package.json",
  ".vsixmanifest",
];
const files = [
  "src/hanja-lens-provider.js",
  "src/control-tower-provider.js",
  "src/utils/local-asset-manager.js",
  "src/tools/research/search-wikipedia.js",
  "src/tools/research/search-ko-person.js",
  "src/tools/research/find-person.js",
  "media/hanja-lens.html",
  "media/hanja-lens.css",
  "media/hanja-lens.js",
  "media/control-tower.html",
  "media/control-tower.css",
  "media/control-tower.js",
  "media/branding.css",
];

function hash(file) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(file))
    .digest("hex");
}

function stage(from, to) {
  const stat = fs.statSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) {
      stage(path.join(from, name), path.join(to, name));
    }
    return;
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (fs.existsSync(to)) assert.equal(hash(to), hash(from), to);
  else fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
  assert.equal(hash(to), hash(from), from);
}

if (process.argv[2] === "stage") {
  for (const file of files) {
    stage(path.join(source, file), path.join(target, "legacy", file));
  }
  for (const folder of ["책관련 코드 분리 보관", "_archive"]) {
    stage(path.join(source, folder), path.join(target, "legacy", folder));
  }
  fs.writeFileSync(
    path.join(target, "migration.json"),
    JSON.stringify(
      {
        source,
        files: files.map((file) => ({
          path: file,
          sha256: hash(path.join(source, file)),
        })),
        archivedFolders: ["책관련 코드 분리 보관", "_archive"],
      },
      null,
      2,
    ) + "\n",
  );
  console.log("Research originals staged and SHA-256 verified.");
}

if (process.argv[2] === "finish") {
  for (const file of files) {
    const from = path.join(source, file);
    const to = path.join(target, "legacy", file);
    if (!fs.existsSync(from)) continue;
    assert.equal(hash(from), hash(to), file);
    fs.unlinkSync(from);
  }
  for (const folder of ["책관련 코드 분리 보관", "_archive"]) {
    const from = path.join(source, folder);
    if (!fs.existsSync(from)) continue;
    stage(from, path.join(target, "legacy", folder));
    fs.rmSync(from, { recursive: true });
  }
  console.log("Verified noncoding files moved to Hermes research workspace.");
}

if (process.argv[2] === "stage-installed") {
  for (const name of installedFiles) {
    const from = path.join(installed, name);
    if (fs.existsSync(from)) {
      stage(from, path.join(target, "installed-snapshot", name));
    }
  }
  console.log("Installed extension snapshot SHA-256 verified.");
}

if (process.argv[2] === "deploy") {
  assert.ok(
    !files.some((file) => fs.existsSync(path.join(source, file))),
    "Finish the verified migration before deployment",
  );
  for (const name of installedFiles) {
    const from = path.join(installed, name);
    if (fs.existsSync(from)) {
      stage(from, path.join(target, "installed-snapshot", name));
    }
  }
  const { createProvider } = require("../test/helpers/provider");
  const provider = createProvider([]).provider;
  const parser = require("@babel/parser");
  const original = parser.parse(
    fs.readFileSync(path.join(installed, "src/provider.js"), "utf8"),
  );
  const declaration = original.program.body.find(
    (node) =>
      node.type === "ClassDeclaration" &&
      node.id.name === "AgenticChatViewProvider",
  );
  for (const method of declaration.body.body) {
    const name = method.key.name;
    if (name.startsWith("_book") || name === "_saveToSFTDatabase") continue;
    assert.equal(
      typeof provider[name],
      "function",
      "Missing installed coding method: " + name,
    );
  }
  for (const folder of ["src", "media", "mcp-servers/book-db", "_archive"]) {
    const from = path.join(installed, folder);
    if (fs.existsSync(from)) fs.rmSync(from, { recursive: true });
  }
  for (const name of ["src", "media"]) {
    stage(path.join(source, name), path.join(installed, name));
  }
  fs.copyFileSync(path.join(source, "package.json"),
    path.join(installed, "package.json"));
  assert.equal(hash(path.join(source, "package.json")),
    hash(path.join(installed, "package.json")));
  console.log("Coding extension deployed; Reload Window is required.");
}
