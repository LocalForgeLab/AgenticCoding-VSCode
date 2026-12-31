"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

test("workspace root remains discoverable even with reduced context",
  async () => {
    const root = "D:\\test\\workspace";
    let directoryReads = 0;
    const vscode = {
      workspace: {
        workspaceFolders: [{ name: "workspace", uri: { fsPath: root } }],
        fs: { readDirectory: async () => {
          directoryReads++;
          return [["sample.js", 1]];
        } },
      },
      window: {},
      FileType: { File: 1, Directory: 2 },
    };
    const module = { exports: {} };
    const file = path.join(__dirname, "../src/chat/workspace-context.js");
    vm.runInNewContext(fs.readFileSync(file, "utf8"), {
      module,
      require: (name) => name === "vscode" ? vscode : require(name),
    });
    const snapshot = module.exports._getWorkspaceSnapshot;
    for (const limit of [6000, 1000]) {
      const result = await snapshot(limit);
      assert.ok(result.includes("Workspace root: " + root));
      assert.equal(result.includes("sample.js"), limit === 6000);
    }
    assert.equal(directoryReads, 1);
  });
