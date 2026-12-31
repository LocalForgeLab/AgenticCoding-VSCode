"use strict";

const vscode = require("vscode");
const path = require("path");
function extractLastDiff(lastAssistantText) {
  if (!lastAssistantText) return null;
  const lines = lastAssistantText.split("\n");
  const diffLines = [];
  let inBlock = false,
    blockIsDiff = false;
  for (const line of lines) {
    if (line.startsWith("```")) {
      if (!inBlock) {
        inBlock = true;
        blockIsDiff =
          line.toLowerCase().includes("diff") ||
          line.toLowerCase().includes("patch");
      } else {
        inBlock = false;
        blockIsDiff = false;
      }
      continue;
    }
    if (inBlock && blockIsDiff) {
      diffLines.push(line);
      continue;
    }
    if (
      line.startsWith("diff --git") ||
      line.startsWith("--- ") ||
      line.startsWith("+++ ")
    ) {
      inBlock = false;
      blockIsDiff = false;
      diffLines.push(line);
    } else if (
      diffLines.length > 0 &&
      !inBlock &&
      (line.startsWith("@@") ||
        line.startsWith("+") ||
        line.startsWith("-") ||
        line.startsWith(" ") ||
        line.startsWith("index ") ||
        line.startsWith("\\"))
    ) {
      diffLines.push(line);
    }
  }
  return diffLines.length > 0 ? diffLines.join("\n") : null;
}
function extractLastCodeBlock(lastAssistantText) {
  if (!lastAssistantText) return null;
  const blocks = lastAssistantText.match(/```(?:\w+)?\n([\s\S]+?)\n```/g);
  if (!blocks) return null;
  const lastBlock = blocks[blocks.length - 1];
  return lastBlock.replace(/```(?:\w+)?\n/, "").replace(/\n```/, "");
}
function parsePatchTarget(patchContent) {
  const m = patchContent.match(/^\+\+\+\s+([^\t\n]+)/m);
  if (!m) return null;
  return m[1].replace(/^[ab]\//, "").trim();
}
function resolveTarget(relPath) {
  const folders = vscode.workspace.workspaceFolders;
  const base = folders?.[0]?.uri.fsPath;
  return base ? path.join(base, relPath) : relPath;
}
function applyPatchInMemory(original, patchContent) {
  const result = original.split("\n");
  const hunkBlocks = patchContent.split(/^@@ /m).slice(1);
  let lineOffset = 0;
  for (const block of hunkBlocks) {
    const header = block.match(/^-(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (!header) continue;
    const origStart = parseInt(header[1], 10) - 1 + lineOffset;
    const patchLines = block.split("\n").slice(1);
    let pos = origStart;
    const removals = [],
      additions = [];
    for (const ln of patchLines) {
      if (ln.startsWith("-")) {
        removals.push(pos++);
      } else if (ln.startsWith("+")) {
        additions.push(ln.slice(1));
      } else if (ln.startsWith(" ")) {
        pos++;
      } else break;
    }
    for (let i = removals.length - 1; i >= 0; i--) {
      result.splice(removals[i], 1);
      lineOffset--;
    }
    result.splice(origStart, 0, ...additions);
    lineOffset += additions.length;
  }
  return result.join("\n");
}
module.exports = {
  extractLastDiff,
  extractLastCodeBlock,
  parsePatchTarget,
  resolveTarget,
  applyPatchInMemory,
};
