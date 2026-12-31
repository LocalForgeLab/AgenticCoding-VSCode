"use strict";

const vscode = require("vscode");
const path = require("path");

function formatSeverity(severity) {
  switch (severity) {
    case 0:
      return "Error";
    case 1:
      return "Warning";
    case 2:
      return "Information";
    case 3:
      return "Hint";
    default:
      return "Error";
  }
}

async function getWorkspaceErrors(args = {}) {
  try {
    if (!vscode.languages || !vscode.languages.getDiagnostics) {
      return {
        content: [
          {
            type: "text",
            text: "VS Code 진단 API를 사용할 수 없습니다. (테스트 환경)",
          },
        ],
      };
    }
    const targetFile = args.path ? String(args.path).trim() : null;
    const diagEntries = vscode.languages.getDiagnostics();
    const results = [];
    const minSeverity = args.warnings ? 1 : 0;
    for (const [uri, diags] of diagEntries) {
      const fsPath = uri.fsPath || uri.path || "";
      if (targetFile && !fsPath.includes(targetFile)) continue;
      for (const diag of diags) {
        const sev =
          typeof diag.severity === "number" ? diag.severity : 0;
        if (sev <= minSeverity) {
          const line = (diag.range?.start?.line ?? 0) + 1;
          const col = (diag.range?.start?.character ?? 0) + 1;
          const label = formatSeverity(sev);
          const relPath = vscode.workspace.asRelativePath
            ? vscode.workspace.asRelativePath(uri)
            : path.basename(fsPath);
          results.push(
            `[${label}] ${relPath}:${line}:${col} - ${diag.message}`,
          );
        }
      }
    }
    if (results.length === 0) {
      const scope = targetFile ? `'${targetFile}' 파일에` : "워크스페이스에";
      const filter = args.warnings ? "에러 또는 경고가" : "에러가";
      return {
        content: [
          {
            type: "text",
            text: `발견된 ${scope} ${filter} 없습니다. (0 problems)`,
          },
        ],
      };
    }
    const maxEntries = Math.min(Number(args.limit) || 20, 50);
    const displayed = results.slice(0, maxEntries);
    const suffix =
      results.length > maxEntries
        ? `\n... (총 ${results.length}건 중 ${maxEntries}건 표시)`
        : "";
    return {
      content: [
        {
          type: "text",
          text: `발견된 문제 (${results.length}건):\n` +
            displayed.join("\n") +
            suffix,
        },
      ],
    };
  } catch (err) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: `진단 정보 조회 실패: ${err.message}`,
        },
      ],
    };
  }
}

module.exports = { getWorkspaceErrors, formatSeverity };
