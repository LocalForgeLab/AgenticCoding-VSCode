"use strict";

const vscode = require("vscode");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
async function handleTool(toolName, args) {
  let fullPath = args.path;
  if (typeof fullPath !== "string" || !fullPath.trim()) {
    return {
      isError: true,
      content: [{ type: "text", text: "A local file path is required." }],
    };
  }
  if (/^https?:\/\//i.test(fullPath.trim())) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text:
            "This is a web URL, not a local path. Use web_fetch with " +
            "the url argument instead. Do not retry it with file tools.",
        },
      ],
    };
  }
  if (!path.isAbsolute(fullPath)) {
    const folders = vscode.workspace.workspaceFolders;
    if (folders && folders.length > 0)
      fullPath = path.join(folders[0].uri.fsPath, fullPath);
  }
  try {
    if (toolName === "read_file") {
      let content = fs.readFileSync(fullPath, args.encoding || "utf8");
      // 행 단위 offset/limit (Hermes 방식)
      if (args.offset !== undefined || args.limit !== undefined) {
        const lines = content.split("\n");
        const start = Math.max(0, (args.offset || 1) - 1);
        const end = args.limit ? start + args.limit : lines.length;
        content = lines.slice(start, end).join("\n");
      }
      // 최대 문자 수 제한 (기본 80,000)
      const maxChars =
        args.maxChars ??
        (vscode.workspace
          .getConfiguration("agenticCoding")
          .get("readFileMaxChars") ||
          80000);
      if (content.length > maxChars) {
        content =
          content.slice(0, maxChars) +
          ("\n\n[...파일이 잘림 — 전체 " +
            `${content.length}` +
            "자 중 " +
            `${maxChars}` +
            "자 표시. offset/limit 파라미터로" +
            " 나머지 조회 가능]");
      }
      return { content: [{ type: "text", text: content }] };
    } else if (toolName === "list_dir") {
      const entries = fs.readdirSync(fullPath, { withFileTypes: true });
      const list = entries
        .map((e) => (e.isDirectory() ? e.name + "/" : e.name))
        .join("\n");
      return { content: [{ type: "text", text: list }] };
    } else {
      if (fs.existsSync(fullPath) &&
        fs.readFileSync(fullPath, "utf8") === args.content)
        return {
          isError: true,
          content: [{ type: "text",
            text: "No change: file already has this content: " + fullPath }],
        };
      const dir = path.dirname(fullPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(fullPath, args.content, "utf8");
      return {
        content: [
          { type: "text", text: "File written successfully: " + fullPath },
        ],
      };
    }
  } catch (e) {
    return {
      isError: true,
      content: [{ type: "text", text: `Error in ${toolName}: ` + e.message }],
    };
  }
}
module.exports = handleTool;
