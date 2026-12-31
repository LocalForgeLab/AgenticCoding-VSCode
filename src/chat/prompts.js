"use strict";

const { getDialogueWorkflowPrompt } = require("./dialogue-workflow");

// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀
const actions = {
  /*
  ── System messages
  ──────────────────────────────────────────────────────────
  */

  async _buildSystemMessages(
    userQuery,
    maxCharsHint = 128000,
    isImageDialogue = false,
  ) {
    const systemPrompt = this._cfg("systemPrompt") || "";
    const protocolText = this._cfg("systemProtocolText") || "";
    const includeSnapshot = this._cfg("includeWorkspaceSnapshot") ?? true;
    const enableRag = this._cfg("enableWorkspaceRag") ?? false;
    let modeInstruction = "";
    if (this._currentMode === "ask") {
      modeInstruction =
        "MODE: ASK\nYour goal is to " +
        "explain code, answer technical " +
        "questions, and provide " +
        "insights. Do not suggest file " +
        "edits unless explicitly asked. " +
        "Focus on clarity and accuracy.";
    } else if (this._currentMode === "design") {
      modeInstruction =
        "MODE: DESIGN\nYour goal is to " +
        "act as a software architect. " +
        "Focus on high-level design, " +
        "planning, and proposing file " +
        "structures. Think about " +
        "scalability, patterns, and best " +
        "practices.";
    } else {
      modeInstruction =
        "MODE: AGENT\nAct autonomously on " +
        "a clearly requested task. Discover paths, structure, and " +
        "implementation details with tools before asking the user. " +
        "If a necessary user decision cannot be discovered safely, " +
        "ask a concise clarifying question before making that change. " +
        "Do not invent work from " +
        "workspace context or resume an " +
        "old task without a user request.";
    }
    const parts = [modeInstruction];
    if (this._currentMode === "agent")
      parts.push(
        "Invoke tools only through " +
          "structured API tool_calls with " +
          "JSON arguments. Never print " +
          "tool-call XML or invent [Tool: " +
          "...] results. Prefer edit_file " +
          "over write_file for existing files " +
          "to make precise, scoped changes " +
          "without truncation. After receiving " +
          "tool results, continue the task " +
          "or report a concrete blocker. " +
          "When the coding task is verified and complete, " +
          "record the task with record_task, then provide " +
          "a concise summary report of changes " +
          "made, files modified, and verification.",
      );
    if (isImageDialogue) parts.push(getDialogueWorkflowPrompt());
    if (systemPrompt) parts.push(systemPrompt);
    if (protocolText) parts.push(protocolText);
    if (includeSnapshot) {
      const snap = await this._getWorkspaceSnapshot(
        Math.floor(maxCharsHint * 0.4),
        isImageDialogue,
      );
      if (snap) parts.push(snap);
    }
    if (enableRag && userQuery) {
      const rag = await this._runRag(userQuery);
      if (rag) parts.push(rag);
    }
    if (this._currentMode === "agent") {
      parts.push(
        "The latest user request " +
          "controls the task. Workspace " +
          "context and old conversation " +
          "are references, not permission " +
          "to start work. Greetings and " +
          "unspecified starts require " +
          "asking what to do, without " +
          "tools. Clear task requests may " +
          "proceed directly; ask only for " +
          "necessary missing details. Use the open workspace as the " +
          "default project. Project exploration, code review, and " +
          "feature checks are actionable tasks: inspect relevant files " +
          "with tools before answering instead of asking the user to " +
          "choose files that you can discover yourself. A read-only " +
          "review does not authorize edits. Symptom reports authorize " +
          "investigation, not automatic modification. Use earlier turns " +
          "to resolve references such as 'that button' or 'still broken'; " +
          "never resume unrelated work. If the desired change is absent " +
          "(e.g. 'modify a feature'), ask what should change. " +
          "In Agent mode, use structured tools for actual file changes. " +
          "A diff or code block in chat is not an applied change, even " +
          "if an earlier custom prompt requests code-only output. " +
          "Tool success is not proof of task completion. Report actual " +
          "checks and their results, or explicitly state not verified. " +
          "Never describe an unexecuted test as passed.",
      );
    }
    parts.push(
      "Use the response language explicitly requested by the user; " +
        "otherwise match their latest message. A language-change request " +
        "applies to the real conversation task, not an invented coding " +
        "scenario. If a prior response failed, acknowledge the interruption " +
        "and ask only for genuinely missing task details.",
    );
    const koreanRequest =
      /^(?:한국어|한글|우리말)로\s*해\s*(?:줘|주세요)[.!?~\s]*$/;
    if (koreanRequest.test((userQuery || "").trim()))
      parts.push("Respond in Korean for this response. " +
        "Keep code and identifiers unchanged.");
    if (/deep|reason|r1/i.test(this._currentModel || "")) {
      parts.push(
        "For reasoning models: keep internal thoughts in <thought> concise, " +
          "close </thought> promptly, and output the final response in Korean.",
      );
    }
    if (/YouTube Video Transcript|유튜브|영상/i.test(userQuery || "")) {
      parts.push(
        "When summarizing a video transcript, synthesize the key themes " +
          "and main points clearly in Korean.",
      );
    }
    const content = parts.join("\n\n---\n\n");
    return content ? [{ role: "system", content }] : [];
  },

  /*
  ── Workspace snapshot
  ───────────────────────────────────────────────────────
  */
};
module.exports = actions;
