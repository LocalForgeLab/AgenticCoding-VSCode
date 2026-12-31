"use strict";

const READ_TOOLS = new Set([
  "list_dir", "glob_files", "grep_files", "read_file", "get_workspace_errors",
]);
const EDIT_TOOLS = new Set(["edit_file", "write_file"]);
const { taskText, executionKind } = require("./task-intent");

class TaskExecution {
  constructor(kind, context = null, maxRounds = 30) {
    this.kind = kind;
    this.context = context;
    this.maxRounds = Number.isInteger(maxRounds)
      ? Math.max(5, Math.min(100, maxRounds))
      : 30;
    this.rounds = 0;
    this.retries = 0;
    this.results = [];
    this.repeated = 0;
    this.lastCall = "";
  }

  filterTools(tools) {
    if (this.kind === "edit") return tools;
    return tools.filter(({ function: tool }) => READ_TOOLS.has(tool.name) ||
      (this.kind === "check" && tool.name === "run_terminal"));
  }

  get prompt() {
    return "EXECUTION TASK: " + this.kind + ". The latest request is an " +
      "instruction to do work, not a request for advice. Use the open " +
      "workspace as the default target; discover its paths with list_dir " +
      "or glob_files. Do not ask what to inspect when the user requested " +
      "project exploration, code review, or a feature check. Inspect " +
      "relevant source files before conclusions or edits. " +
      (this.kind === "edit"
        ? "Make the requested file changes with editing tools."
        : "Do not modify files. Report findings grounded in tool results; " +
          "distinguish static inspection from tests actually executed.") +
      " Ask only when a necessary detail cannot be discovered safely. " +
      "If blocked, report the attempted action and its concrete error. " +
      "Finish with actual actions, files inspected/changed, and limits. " +
      "A successful tool call is not completion of the entire request. " +
      "Do not claim tests passed without corresponding tool evidence." +
      (this.context?.origin ? "\nPrevious user task (reference only): " +
        JSON.stringify(this.context.origin) +
        "\nResolve references using this task and the conversation. " +
        "A symptom report alone does not grant editing permission." : "");
  }

  observe(name, args, failed, text) {
    if (name === "edit_file" && args.old_string === args.new_string)
      failed = true;
    const key = JSON.stringify([name, args]);
    this.repeated = key === this.lastCall ? this.repeated + 1 : 1;
    this.lastCall = key;
    this.results.push({
      name, path: args.path || args.cwd || "",
      command: name === "run_terminal" ? args.command || "" : "",
      failed, detail: text.slice(0, 240),
    });
    return failed;
  }

  get hasExecutionEvidence() {
    return this.results.some((result) => !result.failed &&
      (this.kind === "edit" ? EDIT_TOOLS.has(result.name)
        : this.kind === "check"
          ? ["read_file", "get_workspace_errors", "run_terminal"]
            .includes(result.name)
          : this.kind === "inspect" ? READ_TOOLS.has(result.name)
            : result.name === "read_file"));
  }

  beforeRound() {
    if (this.rounds >= this.maxRounds || this.repeated >= 3)
      throw new Error("Task stopped without reliable completion: " +
        (this.repeated >= 3 ? "the same tool call repeated three times."
          : `the ${this.maxRounds}-round task limit was reached.`) +
        this.report);
    this.rounds++;
  }

  get report() {
    const actions = this.results.slice(-6).map((result) =>
      `${result.failed ? "FAILED" : "OK"} ${result.name}` +
        (result.path ? ` (${result.path})` : "") +
        (result.command ? ` [${result.command}]` : "") +
        (result.failed ? `: ${result.detail}` : ""));
    return "\nExecuted actions: " + (actions.join("; ") || "none") +
      ". Completion is not verified.";
  }

  get finalReport() {
    const ok = this.results.filter((result) => !result.failed);
    const failed = this.results.length - ok.length;
    const commands = this.results.filter((result) => result.command);
    return "\n\n[확장 실행 기록 / Execution evidence]\n" +
      `도구 성공 ${ok.length}회, 실패·차단 ${failed}회.` + this.report +
      "\n터미널 명령: " + (commands.length
        ? commands.map((result) =>
          `${result.failed ? "FAILED" : "OK"}: ${result.command}`).join("; ")
        : "실행 기록 없음. 테스트 통과로 간주하지 않습니다.") +
      "\n도구 성공은 요청 전체 완료나 기능 정상 동작을 증명하지 않습니다.";
  }

  retry(allMessages, roundText) {
    if (this.retries >= 2)
      throw new Error("Requested task was not completed after 2 retries." +
        this.report);
    this.retries++;
    allMessages.push({ role: "assistant", content: roundText });
    allMessages.push({
      role: "user",
      content: this.prompt + "\nThe last response did not perform the " +
        "requested work. Advice, promises, and unnecessary questions do " +
        "not complete this task. " + this.report,
    });
  }
}

module.exports = { TaskExecution, executionKind, taskText };
