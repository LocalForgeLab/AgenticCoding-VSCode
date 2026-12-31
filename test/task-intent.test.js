"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  taskText, executionKind, resolveExecutionTask,
} = require("../src/chat/task-intent");
const { createProvider } = require("./helpers/provider");
const { getBuiltinToolDefs } = require("../src/mcp/tool-defs");

function resolve(...texts) {
  return resolveExecutionTask(texts.map((content) =>
    ({ role: "user", content })), "agent");
}

function tool(name, args) {
  return { finishReason: "tool_calls", toolCalls: [{
    id: "call_" + name, type: "function",
    function: { name, arguments: JSON.stringify(args) },
  }] };
}

test("short tasks, symptoms, negations and incomplete changes", () => {
  for (const [text, expected] of [
    ["현재 프로젝트 코드리뷰", "review"],
    ["폴더탐색", "inspect"],
    ["*** 폴더 탐색", "inspect"],
    ["*** 기능 오류", "diagnose"],
    ["**** 동작 안함", "diagnose"],
    ["저장 버튼 작동 안 함", "diagnose"],
    ["여전히 안됨", "diagnose"],
    ["기능 수정", null],
    ["기능 수정해줘", null],
    ["저장 버튼 동작 안함 수정해줘", "edit"],
    ["코드 리뷰만 하고 수정하지 마", "review"],
    ["Review this project, do not edit files", "review"],
    ["폴더 탐색하지 마", null],
    ["오류란 무엇인가?", null],
    ["동작 안함은 무슨 뜻이야?", null],
    ["그 버튼 설명해줘", null],
    ["그만", null],
    ["Please review the current project and report bugs in the " +
      "implementation without changing any files", "review"],
  ]) assert.equal(executionKind(text, "agent"), expected, text);
});

test("task text handles strings, images, and unexpected content safely", () => {
  assert.equal(taskText({ content: "코드 리뷰" }), "코드 리뷰");
  assert.equal(taskText({ content: [
    { type: "text", text: "코드 리뷰" }, { type: "image_url" },
  ] }), "코드 리뷰");
  for (const content of [undefined, null, {}, 1])
    assert.equal(taskText({ content }), "");
});

test("explicit continuation uses only a nearby related task", () => {
  assert.equal(resolve("폴더탐색", "계속").kind, "inspect");
  assert.equal(resolve("코드 리뷰", "계속", "이어서").kind, "review");
  const linked = resolve("저장 버튼 오류 수정해줘", "그 버튼 동작 안함");
  assert.equal(linked.kind, "diagnose");
  assert.equal(linked.origin, "저장 버튼 오류 수정해줘");
  assert.equal(resolve("저장 버튼 오류 수정해줘", "여전히 안됨").kind,
    "diagnose");
  assert.equal(resolve("코드 리뷰", "그 버튼 수정해줘", "계속").kind, "edit");
  assert.equal(resolve("저장 버튼 오류 수정해줘", "그 버튼 설명해줘"), null);
  assert.equal(resolve("코드 리뷰", "오늘 날씨", "계속"), null);
  assert.equal(resolve("계속"), null);
  assert.equal(resolve("코드 리뷰", "그만", "계속"), null);
  assert.equal(resolve("코드 리뷰", "계속하지 마"), null);
  const chain = ["코드 리뷰", ...Array(7).fill("계속")];
  assert.equal(resolve(...chain), null);
  assert.equal(resolveExecutionTask([
    { role: "user", content: "코드 리뷰" },
  ], "ask"), null);
});

test("symptom follow-up reads source without inherited editing permission",
  async () => {
    const f = createProvider(["active-qwen.gguf"], undefined, [
      tool("read_file", { path: "save.js" }),
      { text: "원인을 조사했습니다.", finishReason: "stop" },
    ]);
    f.provider._currentMode = "agent";
    f.provider._history.push(
      { role: "user", content: "저장 버튼 오류 수정해줘" },
      { role: "assistant", content: "수정했지만 실행 미검증." },
    );
    f.provider.mcpManager.getTools = getBuiltinToolDefs;
    await f.provider._sendChat("그 버튼 동작 안함");
    assert.equal(f.requests.length, 2);
    const names = f.requests[0].body.tools.map((t) => t.function.name);
    for (const forbidden of ["write_file", "edit_file", "run_terminal"])
      assert.equal(names.includes(forbidden), false);
    const system = f.requests[0].body.messages
      .filter((m) => m.role === "system").map((m) => m.content).join("\n");
    assert.match(system, /저장 버튼 오류 수정해줘/);
    assert.equal(f.logs.find((log) => log.type === "task_intent").linked,
      true);
    const answer = f.provider._history.at(-1).content;
    assert.match(answer, /원인을 조사했습니다/);
    assert.match(answer, /Execution evidence/);
    assert.match(answer, /OK read_file \(save.js\)/);
    assert.match(answer, /실행 기록 없음/);
    assert.match(answer, /not verified/);
  });

test("folder exploration can report after a real listing", async () => {
  const f = createProvider(["active-qwen.gguf"], undefined, [
    tool("list_dir", { path: "." }),
    { text: "구조를 확인했습니다.", finishReason: "stop" },
  ]);
  f.provider._currentMode = "agent";
  await f.provider._sendChat("폴더탐색");
  assert.equal(f.requests.length, 2);
  assert.equal(f.requests[0].body.tool_choice, "required");
  assert.equal(f.requests[1].body.tool_choice, "auto");
  assert.match(f.provider._history.at(-1).content, /OK list_dir/);
});

test("generic change allows a necessary question without forcing edits",
  async () => {
    const f = createProvider(["active-qwen.gguf"], undefined, [
      { text: "어떤 기능을 어떻게 바꿀까요?", finishReason: "stop" },
    ]);
    f.provider._currentMode = "agent";
    await f.provider._sendChat("기능 수정");
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].body.tool_choice, "auto");
    assert.equal(f.executions.length, 0);
  });

test("final evidence distinguishes command outcome from task verification",
  async () => {
    const f = createProvider(["active-qwen.gguf"], undefined, [
      tool("run_terminal", { command: "npm test", cwd: "D:\\fixture" }),
      { text: "검사 결과입니다.", finishReason: "stop" },
    ]);
    f.provider._currentMode = "agent";
    f.provider.mcpManager.getTools = getBuiltinToolDefs;
    await f.provider._sendChat("기능점검");
    const answer = f.provider._history.at(-1).content;
    assert.match(answer, /OK: npm test/);
    assert.match(answer, /정상 동작을 증명하지 않습니다/);
    assert.match(answer, /not verified/);
  });

test("legacy custom code-output instructions are followed by Agent rules",
  async () => {
    const f = createProvider([], undefined, [], {
      includeWorkspaceSnapshot: false,
      systemPrompt: "Only output unified diffs.",
    });
    f.provider._currentMode = "agent";
    delete f.provider._buildSystemMessages;
    const [system] = await f.provider._buildSystemMessages("코드 리뷰");
    assert.ok(system.content.indexOf("In Agent mode, use structured tools") >
      system.content.indexOf("Only output unified diffs."));
    assert.match(system.content, /Symptom reports authorize investigation/);
    assert.match(system.content, /Never describe an unexecuted test/);
  });

test("model output limits still display execution evidence", async () => {
  for (const finishReason of ["length", "repetition"]) {
    const f = createProvider(["active-qwen.gguf"], undefined, [
      { text: "작업을 진행하겠습니다.", finishReason },
    ], { maxAutoContinuations: 0 });
    f.provider._currentMode = "agent";
    await f.provider._sendChat("코드 리뷰");
    assert.equal(f.requests.length, 1);
    assert.match(f.provider._history.at(-1).content, /Execution evidence/);
    assert.match(f.provider._history.at(-1).content, /not verified/);
  }
});

test("cancelled model output does not append a final task report", async () => {
  const f = createProvider(["active-qwen.gguf"], undefined, [
    { aborted: true },
  ]);
  f.provider._currentMode = "agent";
  await f.provider._sendChat("코드 리뷰");
  assert.equal(f.messages.some((m) =>
    m.text?.includes("Execution evidence")), false);
});
