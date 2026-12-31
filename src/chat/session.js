"use strict";

const vscode = require("vscode");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { REPETITION_NOTICE } = require("./repetition-guard");

// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀
const actions = {
  /*
  ── History
  ──────────────────────────────────────────────────────────
  */

  _getRequestHistory() {
    return this._history.map((message) => {
      if (message.role !== "assistant" ||
        typeof message.content !== "string" ||
        !message.content.endsWith(REPETITION_NOTICE)) return message;
      return {
        role: "assistant",
        content: "The previous response was interrupted due to repetitive " +
          "generation. The failed output is omitted from this request.",
      };
    });
  },
  _trimHistory(history, maxChars) {
    const getLen = (c) => {
      if (typeof c === "string") return c.length;
      if (Array.isArray(c))
        return c.reduce(
          (acc, item) => acc + (item.type === "text" ? item.text.length : 1000),
          0,
        );
      return 0;
    };
    let total = history.reduce((s, m) => s + getLen(m.content), 0);
    while (total > maxChars && history.length > 1) {
      const removed = history.shift();
      total -= getLen(removed.content);
    }
    return history;
  },
  /*
  ── Patch operations
  ─────────────────────────────────────────────────────────
  */
  resetConversation() {
    this._abortController?.abort();
    this._cancelPendingApprovals();
    this._history = [];
    this._lastAssistantText = "";
    this._context.workspaceState.update("chatHistory", []);
    this._postMsg({ type: "conversationReset" });
  },
  async insertSelectionIntoDraft() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const sel = editor.document.getText(editor.selection);
    if (!sel) {
      vscode.window.showInformationMessage("No text selected.");
      return;
    }
    const lang = editor.document.languageId;
    this._postMsg({
      type: "setDraft",
      text: "```" + lang + "\n" + sel + "\n```",
    });
  },
  async insertCurrentFileIntoDraft() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const doc = editor.document;
    const lang = doc.languageId;
    const fileName = path.basename(doc.fileName);
    this._postMsg({
      type: "setDraft",
      text: "**" + fileName + "**\n```" + lang + "\n" + doc.getText() + "\n```",
    });
  },
  async exportSession() {
    if (!this._history.length) {
      vscode.window.showInformationMessage("No conversation to export.");
      return;
    }
    const lines = [
      "# Chat Session Export",
      "",
      "Generated: " + new Date().toISOString(),
      "",
    ];
    for (const msg of this._history) {
      lines.push("## " + (msg.role === "user" ? "User" : "Assistant"), "");
      lines.push(
        typeof msg.content === "string"
          ? msg.content
          : JSON.stringify(msg.content, null, 2),
      );
      lines.push("");
    }
    const uri = await vscode.window.showSaveDialog({
      filters: { Markdown: ["md"], Text: ["txt"] },
      defaultUri: vscode.Uri.file(
        path.join(os.homedir(), "chat-session-" + Date.now() + ".md"),
      ),
    });
    if (!uri) return;
    fs.writeFileSync(uri.fsPath, lines.join("\n"), "utf8");
    vscode.window.showInformationMessage(
      "Session exported to " + path.basename(uri.fsPath),
    );
  },
  async continueLastResponse() {
    if (this._streaming || !this._history.length) return;
    await this._sendChat("Please continue from where you left off.");
  },

  /*
  ── Operation log
  ──────────────────────────────────────────────────────────
  */
};
module.exports = actions;
