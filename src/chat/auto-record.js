"use strict";

const fs = require("fs");
const path = require("path");
const {
  buildRecordContent,
  getTodayString,
} = require("../tools/fs/record-task");

const INTERRUPT_PATTERN =
  /task limit|repeated three times|timed out|aborted|recovery|not completed/i;

function getWorkspaceDir() {
  try {
    const vscode = require("vscode");
    return vscode.workspace?.workspaceFolders?.[0]?.uri?.fsPath || "";
  } catch (_) {
    return "";
  }
}

function timeStamp() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}${mm}${ss}`;
}

const WORK_LOG_MAX_CHARS = 2500;

function saveInterruptedRecord({ workspaceDir, userText, errorMessage, mode }) {
  const projectDir = workspaceDir || getWorkspaceDir();
  if (mode !== "agent" || !projectDir || !errorMessage) return null;
  if (!INTERRUPT_PATTERN.test(errorMessage)) return null;
  try {
    const dir = path.join(projectDir, "AgentLogs");
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const today = getTodayString();
    const filename = `${today}_중단기록_${timeStamp()}.md`;
    const fullPath = path.join(dir, filename);
    const taskLine = String(userText || "").trim().slice(0, 300);
    const body = buildRecordContent({
      title: `${today} 자동 중단 기록`,
      overview: `요청 작업: ${taskLine || "(내용 없음)"}`,
      background: "라운드 제한/타임아웃/오류로 중단되어 자동 저장됨.",
      files: [],
      results: `중단 사유: ${errorMessage}`,
    });
    fs.writeFileSync(fullPath, body, "utf8");
    return fullPath;
  } catch (_) {
    return null;
  }
}

function truncateText(text, maxChars = WORK_LOG_MAX_CHARS) {
  const value = String(text ?? "").trim();
  if (value.length <= maxChars) return value;
  return (
    value.slice(0, maxChars) +
    `\n...(총 ${value.length}자 중 ${maxChars}자까지만 저장)`
  );
}

function appendWorkLog({ workspaceDir, heading, body, maxChars }) {
  const projectDir = workspaceDir || getWorkspaceDir();
  if (!projectDir) return null;
  const dir = path.join(projectDir, "AgentLogs");
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const today = getTodayString();
    const project = path.basename(projectDir);
    const fullPath = path.join(dir, `${today}_실시간_작업로그.md`);
    const now = timeStamp();
    const hhmmss = `${now.slice(0, 2)}:${now.slice(2, 4)}:${now.slice(4, 6)}`;
    const content = truncateText(body, maxChars || WORK_LOG_MAX_CHARS);
    const label = project ? `[${project}] ${heading}` : heading;
    const block =
      `\n## [${hhmmss}] ${label}\n` +
      (content ? `\n${content}\n` : "\n(내용 없음)\n");
    if (!fs.existsSync(fullPath)) {
      fs.writeFileSync(fullPath, `# ${today} 실시간 작업 로그\n${block}`, "utf8");
    } else {
      fs.appendFileSync(fullPath, block, "utf8");
    }
    return fullPath;
  } catch (_) {
    return null;
  }
}

module.exports = {
  saveInterruptedRecord,
  appendWorkLog,
  truncateText,
  WORK_LOG_MAX_CHARS,
};
