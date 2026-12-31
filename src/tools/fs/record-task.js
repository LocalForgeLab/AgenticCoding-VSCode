"use strict";

const fs = require("fs");
const path = require("path");

function getTodayString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function sanitizeTitle(rawTitle) {
  const base = String(rawTitle || "작업내용")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, "_");
  return base || "작업내용";
}

function buildRecordContent({ title, overview, background, files, results }) {
  const lines = [
    `# ${title}`,
    "",
    "## 1. 작업 개요",
    overview ? `- ${overview.trim()}` : "- 작업 완료.",
    "",
    "## 2. 작업 배경 및 이유",
    background ? `- ${background.trim()}` : "- 사용자 요청에 따른 작업.",
    "",
    "## 3. 수정한 파일 및 상세 위치",
  ];
  if (Array.isArray(files) && files.length > 0) {
    for (const f of files) {
      if (typeof f === "string") {
        lines.push(`- ${f}`);
      } else if (f && typeof f === "object") {
        const p = f.path || f.file || "파일";
        const d = f.desc || f.detail || "";
        lines.push(`- \`${p}\`${d ? `: ${d}` : ""}`);
      }
    }
  } else if (typeof files === "string" && files.trim()) {
    lines.push(`- ${files.trim()}`);
  } else {
    lines.push("- 수정한 파일 내역 없음.");
  }
  lines.push(
    "",
    "## 4. 검증 결과",
    results ? `- ${results.trim()}` : "- 검증 완료.",
    "",
  );
  return lines.join("\n");
}

function resolveTargetDir(workspaceDir) {
  const base = workspaceDir || process.cwd();
  return path.join(base, "작업기록");
}

async function recordTask(args) {
  const title = sanitizeTitle(args.title);
  const today = getTodayString();
  const filename = `${today}_${title}.md`;
  const targetDir = resolveTargetDir(args.workspace_dir);
  try {
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    const fullPath = path.join(targetDir, filename);
    const body = buildRecordContent({
      title: `${today} ${args.title || "작업 기록"}`,
      overview: args.overview,
      background: args.background,
      files: args.files,
      results: args.results,
    });
    fs.writeFileSync(fullPath, body, "utf8");
    return {
      content: [
        {
          type: "text",
          text: `작업기록이 성공적으로 저장되었습니다: ${fullPath}`,
        },
      ],
    };
  } catch (err) {
    return {
      isError: true,
      content: [{ type: "text", text: `작업기록 저장 실패: ${err.message}` }],
    };
  }
}

module.exports = {
  recordTask,
  buildRecordContent,
  getTodayString,
  sanitizeTitle,
};
