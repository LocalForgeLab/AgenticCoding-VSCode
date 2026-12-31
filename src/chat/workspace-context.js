"use strict";

const vscode = require("vscode");
const path = require("path");

// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀
const actions = {
  /*
  ── File context & models
  ────────────────────────────────────────────────────
  */

  async _addFileContext() {
    const uris = await vscode.window.showOpenDialog({
      canSelectMany: true,
      openLabel: "Attach to Chat",
      filters: {
        "Documents & Images": [
          "js",
          "ts",
          "py",
          "md",
          "txt",
          "json",
          "html",
          "css",
          "png",
          "jpg",
          "jpeg",
          "webp",
          "gif",
          "bmp",
        ],
      },
    });
    if (!uris || !uris.length) return;
    const {
      IMAGE_EXTS,
      optimizeImageFile,
      formatImageAttachment,
    } = require("./image-handler");
    for (const uri of uris) {
      const ext = path.extname(uri.fsPath).toLowerCase();
      if (IMAGE_EXTS.has(ext)) {
        const readyPath = optimizeImageFile(uri.fsPath);
        this._postMsg({
          type: "setDraft",
          text: formatImageAttachment(readyPath),
        });
      } else {
        try {
          const bytes = await vscode.workspace.fs.readFile(uri);
          const content = Buffer.from(bytes).toString("utf8");
          const fileName = path.basename(uri.fsPath);
          const lang = ext.slice(1) || "text";
          this._postMsg({
            type: "setDraft",
            text: `**File: ${fileName}**\n\`\`\`${lang}\n${content}\n\`\`\``,
          });
        } catch (e) {
          vscode.window.showErrorMessage("Failed to read file: " + e.message);
        }
      }
    }
  },
  /*
  ── Workspace snapshot
  ───────────────────────────────────────────────────────
  */

  async _getWorkspaceSnapshot(maxFileChars = 6000, isImageDialogue = false) {
    try {
      const folders = vscode.workspace.workspaceFolders;
      const activeEditor = vscode.window.activeTextEditor;
      const lines = ["## Workspace Context"];
      const minimal = maxFileChars < 2000;
      if (folders?.length) {
        lines.push("### Project structure");
        for (const folder of folders.slice(0, 3)) {
          lines.push("Workspace root: " + folder.uri.fsPath);
          if (minimal) continue;
          try {
            const entries = await vscode.workspace.fs.readDirectory(folder.uri);
            const dirs = entries
              .filter(([, t]) => t === vscode.FileType.Directory)
              .map(([n]) => n + "/")
              .slice(0, 20);
            const files = entries
              .filter(([, t]) => t === vscode.FileType.File)
              .map(([n]) => n)
              .slice(0, 30);
            lines.push(
              "**" + folder.name + "**: " + [...dirs, ...files].join(", "),
            );
            const recUri = vscode.Uri.joinPath(folder.uri, "작업기록");
            try {
              const recEntries = await vscode.workspace.fs.readDirectory(
                recUri,
              );
              const recent = recEntries
                .filter(
                  ([n, t]) =>
                    t === vscode.FileType.File && /\.(md|txt)$/i.test(n),
                )
                .map(([n]) => n)
                .sort()
                .slice(-3)
                .reverse();
              if (recent.length) {
                lines.push(
                  "Recent task records (작업기록): " + recent.join(", "),
                );
              }
            } catch (_) {}
          } catch (_) {}
        }
      }
      if (activeEditor) {
        const doc = activeEditor.document;
        const lang = doc.languageId;
        const fileName = path.basename(doc.fileName);
        if (isImageDialogue) {
          lines.push(
            "### Active file: " +
              fileName +
              " (" +
              lang +
              ", reference only - do not edit without explicit request)",
          );
        } else {
          const content = doc.getText();
          const limit = Math.max(500, maxFileChars);
          const body =
            content.length > limit
              ? content.slice(0, limit) + "\n...(truncated)"
              : content;
          lines.push(
            "### Active file: " +
              fileName +
              " (" +
              lang +
              ")\n```" +
              lang +
              "\n" +
              body +
              "\n```",
          );
        }
      }
      return lines.join("\n");
    } catch (_) {
      return "";
    }
  },

  /*
  ── RAG
  ──────────────────────────────────────────────────────────
  */
};
module.exports = actions;
