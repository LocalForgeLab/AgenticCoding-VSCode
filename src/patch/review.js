"use strict";

const {
  parsePatchTarget,
  resolveTarget,
  applyPatchInMemory,
} = require("./patch-utils");
const vscode = require("vscode");
const path = require("path");
const fs = require("fs");
const os = require("os");

// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀
const actions = {
  async saveReviewNote(text) {
    if (!this._lastPatchPath || !this._patchesDir) {
      vscode.window.showWarningMessage("No patch context for review note.");
      return;
    }
    const note =
      text ||
      (await vscode.window.showInputBox({
        prompt: "Review note",
        placeHolder: "Enter your review note...",
      }));
    if (!note) return;
    const noteFile = this._lastPatchPath.replace(/\.patch$/, ".notes.md");
    fs.appendFileSync(
      noteFile,
      "\n- [" + new Date().toISOString() + "] " + note,
      "utf8",
    );
    vscode.window.showInformationMessage("Review note saved.");
    this._logOp("reviewNote", { note: note.slice(0, 100) });
  },
  async compareLastPatch() {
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
        "Cannot determine target file from patch.",
      );
      return;
    }
    const full = resolveTarget(rel);
    if (!fs.existsSync(full)) {
      vscode.window.showWarningMessage("Target file not found: " + full);
      return;
    }
    const original = fs.readFileSync(full, "utf8");
    const patched = applyPatchInMemory(original, content);
    const tmpPath = path.join(
      os.tmpdir(),
      "agentic-patched-" + Date.now() + "-" + path.basename(full),
    );
    fs.writeFileSync(tmpPath, patched, "utf8");
    await vscode.commands.executeCommand(
      "vscode.diff",
      vscode.Uri.file(full),
      vscode.Uri.file(tmpPath),
      path.basename(full) + " ↔ patched",
    );
  },
  /*
  ── Other commands
  ──────────────────────────────────────────────────────────
  */
  async insertHunkReviewTemplate() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const template =
      "<!-- HUNK REVIEW " +
      "-->\n**Status**: [ ] Approved / " +
      "[ ] Needs Changes / [ ] " +
      "Rejected\n**Notes**: \n\n";
    await editor.edit((eb) => eb.insert(editor.selection.active, template));
  },
  async insertReviewStatusTag() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const options = [
      "✅ Approved",
      "🔄 Needs Changes",
      "❌ Rejected",
      "⏳ Pending Review",
    ];
    const pick = await vscode.window.showQuickPick(options, {
      placeHolder: "Select review status",
    });
    if (!pick) return;
    await editor.edit((eb) => eb.insert(editor.selection.active, pick));
  },
};
module.exports = actions;
