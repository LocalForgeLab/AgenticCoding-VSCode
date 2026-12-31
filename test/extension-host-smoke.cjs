"use strict";

const assert = require("node:assert/strict");
const vscode = require("vscode");

async function run() {
  const extension = vscode.extensions.getExtension(
    "plain-local.agentic-coding-local-chat",
  );
  assert.ok(extension, "Extension must be registered");
  await extension.activate();
  assert.equal(extension.isActive, true);
  const commands = await vscode.commands.getCommands(true);
  assert.ok(commands.includes("agenticCoding.focusChat"));
  await vscode.commands.executeCommand("agenticCoding.focusChat");
  console.log("PASS: extension activation and chat command in VS Code");
}

module.exports = { run };
