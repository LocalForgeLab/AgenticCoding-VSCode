"use strict";

const { parsePatchTarget, resolveTarget } = require("./patch-utils");
const vscode = require("vscode");
const fs = require("fs");

// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀
const actions = {
  async openLastPatchTarget() {
    if (!this._lastPatchPath || !fs.existsSync(this._lastPatchPath)) {
      vscode.window.showWarningMessage(
        "No patch saved. Use 'Save Last Diff' first.",
      );
      return;
    }
    const content = fs.readFileSync(this._lastPatchPath, "utf8");
    const rel = parsePatchTarget(content);
    if (!rel) {
      vscode.window.showWarningMessage(
        "Could not determine patch target file.",
      );
      return;
    }
    const full = resolveTarget(rel);
    if (!fs.existsSync(full)) {
      vscode.window.showWarningMessage("Target file not found: " + full);
      return;
    }
    await vscode.window.showTextDocument(
      await vscode.workspace.openTextDocument(full),
    );
  },
  async reviewLastPatchPair() {
    if (!this._lastPatchPath || !fs.existsSync(this._lastPatchPath)) {
      vscode.window.showWarningMessage(
        "No patch saved. Use 'Save Last Diff' first.",
      );
      return;
    }
    await vscode.commands.executeCommand("workbench.action.splitEditorRight");
    await this.openLastPatch();
    await vscode.commands.executeCommand(
      "workbench.action.focusFirstEditorGroup",
    );
    await this.openLastPatchTarget();
  },
  async jumpToPatchHunk() {
    if (!this._lastPatchPath || !fs.existsSync(this._lastPatchPath)) {
      vscode.window.showWarningMessage(
        "No patch saved. Use 'Save Last Diff' first.",
      );
      return;
    }
    const content = fs.readFileSync(this._lastPatchPath, "utf8");
    const hunks = [];
    const re = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/gm;
    let m;
    while ((m = re.exec(content)) !== null) {
      hunks.push({
        label: "Line " + m[2] + ": " + (m[3].trim() || "(hunk)"),
        line: parseInt(m[2], 10),
      });
    }
    if (!hunks.length) {
      vscode.window.showInformationMessage("No hunks found in patch.");
      return;
    }
    const pick = await vscode.window.showQuickPick(hunks.map((h) => h.label));
    if (!pick) return;
    const hunk = hunks.find((h) => h.label === pick);
    if (!hunk) return;
    const rel = parsePatchTarget(content);
    if (!rel) return;
    const full = resolveTarget(rel);
    if (!fs.existsSync(full)) {
      vscode.window.showWarningMessage("File not found: " + full);
      return;
    }
    const doc = await vscode.workspace.openTextDocument(full);
    const editor = await vscode.window.showTextDocument(doc);
    const pos = new vscode.Position(Math.max(0, hunk.line - 1), 0);
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(
      new vscode.Range(pos, pos),
      vscode.TextEditorRevealType.InCenter,
    );
  },
};
module.exports = actions;
