"use strict";

const { extractLastDiff, extractLastCodeBlock } = require("./patch-utils");
const vscode = require("vscode");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");

// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀
const actions = {
  /*
  ── Patch operations
  ─────────────────────────────────────────────────────────
  */

  async copyLastDiff() {
    const diff = extractLastDiff(this._lastAssistantText);
    if (!diff) {
      vscode.window.showInformationMessage("No diff found in last response.");
      return;
    }
    await vscode.env.clipboard.writeText(diff);
    vscode.window.showInformationMessage("Diff copied to clipboard.");
  },
  async saveLastDiff() {
    let content = extractLastDiff(this._lastAssistantText);
    let isDiff = true;
    if (!content) {
      content = extractLastCodeBlock(this._lastAssistantText);
      isDiff = false;
    }
    if (!content) {
      vscode.window.showWarningMessage(
        "No code or diff found in the last response.",
      );
      return;
    }
    if (!this._patchesDir) {
      vscode.window.showErrorMessage("No storage path available.");
      return;
    }
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    const savePath = path.join(
      this._patchesDir,
      (isDiff ? "patch-" : "code-") + ts + (isDiff ? ".patch" : ".txt"),
    );
    fs.writeFileSync(savePath, content, "utf8");
    this._lastPatchPath = savePath;
    vscode.window.showInformationMessage(
      `Result saved: ${path.basename(savePath)}`,
    );
    this._logOp("saveResult", { path: savePath, isDiff });
  },
  async _saveToSFTDatabase(assistantText) {
    const text = assistantText || this._lastAssistantText;
    if (!text) {
      vscode.window.showWarningMessage("저장할 내용이 없습니다.");
      return;
    }
    const projectRoot =
      vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || "AgenticCoding";
    const sftEntry = {
      instruction:
        this._history.length > 1
          ? this._history[this._history.length - 2].content
          : "",
      output: text,
      metadata: {
        source: "vscode_sidebar",
        project: path.basename(projectRoot),
        timestamp: new Date().toISOString(),
      },
    };
    this._logOp("sft_export", sftEntry);
    vscode.window.showInformationMessage("📝 저장 완료 (JSONL)");
  },
  async applyLastPatch() {
    if (!this._lastPatchPath || !fs.existsSync(this._lastPatchPath)) {
      vscode.window.showWarningMessage(
        "No patch available. Use 'Save Last Diff' first.",
      );
      return;
    }
    const folders = vscode.workspace.workspaceFolders;
    if (!folders?.length) {
      vscode.window.showWarningMessage("No workspace folder open.");
      return;
    }
    const cwd = folders[0].uri.fsPath;
    await new Promise((resolve) => {
      const proc = spawn(
        "git",
        ["apply", "--whitespace=nowarn", this._lastPatchPath],
        { cwd },
      );
      let stderr = "";
      proc.stderr.on("data", (d) => (stderr += d.toString()));
      proc.on("close", (code) => {
        if (code === 0) {
          vscode.window.showInformationMessage("Patch applied successfully.");
          this._logOp("applyPatch", {
            path: this._lastPatchPath,
            success: true,
          });
        } else {
          vscode.window.showErrorMessage("git apply failed: " + stderr.trim());
          this._logOp("applyPatch", {
            path: this._lastPatchPath,
            success: false,
            error: stderr.trim(),
          });
        }
        resolve();
      });
      proc.on("error", (e) => {
        vscode.window.showErrorMessage("Failed to run git: " + e.message);
        resolve();
      });
    });
  },
  async openLastPatch() {
    if (!this._lastPatchPath || !fs.existsSync(this._lastPatchPath)) {
      vscode.window.showWarningMessage(
        "No patch saved yet. Use 'Save Last Diff' first.",
      );
      return;
    }
    await vscode.window.showTextDocument(
      await vscode.workspace.openTextDocument(this._lastPatchPath),
    );
  },
  async revealPatchesFolder() {
    if (!this._patchesDir) {
      vscode.window.showWarningMessage("No patches folder available.");
      return;
    }
    await vscode.commands.executeCommand(
      "revealFileInOS",
      vscode.Uri.file(this._patchesDir),
    );
  },
};
module.exports = actions;
