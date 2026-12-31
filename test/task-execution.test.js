"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createProvider } = require("./helpers/provider");
const { loadTools } = require("./helpers/tools");
const { getBuiltinToolDefs } = require("../src/mcp/tool-defs");
const { TaskExecution, executionKind } =
  require("../src/chat/task-execution");

function call(name, args) {
  return {
    finishReason: "tool_calls",
    toolCalls: [{
      id: "call_" + name, type: "function",
      function: { name, arguments: JSON.stringify(args) },
    }],
  };
}

function setup(completions, config) {
  const fixture = createProvider(
    ["active-qwen.gguf"], undefined, completions, config,
  );
  fixture.provider._currentMode = "agent";
  fixture.provider.mcpManager.getTools = getBuiltinToolDefs;
  return fixture;
}

test("explicit workspace tasks are distinct from conversation", () => {
  for (const [text, kind] of [
    ["프로젝트 구조 탐색 후 보고", "inspect"],
    ["코드 리뷰", "review"],
    ["기능점검", "check"],
    ["sample.js 실제로 수정해줘", "edit"],
    ["수정하지 말고 코드 리뷰해줘", "review"],
    ["안녕", null],
    ["시작", null],
    ["코드 리뷰 어떻게 해?", null],
    ["예) 프로젝트 구조 탐색 후 보고", null],
    ["예를 들어 코드 리뷰", null],
    ["구현전 재검토해야함", null],
  ]) assert.equal(executionKind(text, "agent"), kind, text);
  assert.equal(executionKind("코드 리뷰", "ask"), null);
  assert.equal(executionKind("파일 수정해줘", "design"), null);
});

test("all three user examples execute reads instead of asking scope",
  async () => {
    for (const request of [
      "프로젝트 구조 탐색 후 보고", "코드 리뷰", "기능점검",
    ]) {
      const f = setup([
        { text: "어떤 파일을 볼까요?", finishReason: "stop" },
        call("read_file", { path: "sample.js" }),
        { text: "sample.js를 확인했습니다.", finishReason: "stop" },
      ]);
      await f.provider._sendChat(request);
      assert.equal(f.requests.length, 3, request);
      assert.equal(f.executions.length, 1);
      assert.equal(f.requests[0].body.tool_choice, "required");
      assert.equal(f.requests[2].body.tool_choice, "auto");
      const names = f.requests[0].body.tools.map((t) => t.function.name);
      assert.equal(names.includes("write_file"), false);
      assert.equal(names.includes("edit_file"), false);
      assert.equal(names.includes("web_search"), false);
      assert.equal(f.messages.some((m) => m.type === "error"), false);
      assert.equal(f.logs.some((log) => log.type === "task_retry"), true);
    }
  });

test("prose-only execution stops after two retries without false completion",
  async () => {
    const f = setup(Array.from({ length: 3 }, () => ({
      text: "수정하겠습니다.", finishReason: "stop",
    })));
    await f.provider._sendChat("sample.js 수정해줘");
    assert.equal(f.requests.length, 3);
    assert.equal(f.executions.length, 0);
    assert.match(f.messages.find((m) => m.type === "error").text,
      /not completed after 2 retries/);
    assert.equal(f.provider._history.at(-1).role, "user");
  });

test("editing instruction changes a real temporary file", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agentic-execution-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "sample.js");
  fs.writeFileSync(file, "module.exports = 1;\n");
  const f = setup([
    call("read_file", { path: file }),
    call("edit_file", {
      path: file, old_string: "= 1", new_string: "= 2",
    }),
    { text: "sample.js의 반환값을 변경했습니다.", finishReason: "stop" },
  ]);
  const tools = loadTools(() => ({})).fs;
  f.provider.mcpManager.callTool = tools.handleFsTool;
  await f.provider._sendChat("sample.js 실제로 수정해줘");
  assert.equal(fs.readFileSync(file, "utf8"), "module.exports = 2;\n");
  assert.equal(f.requests[1].body.tool_choice, "required");
  assert.equal(f.requests[2].body.tool_choice, "auto");
  assert.equal(f.messages.some((m) => m.type === "error"), false);
});

test("failed edit does not satisfy an editing request", async () => {
  const f = setup([
    call("edit_file", {
      path: "missing.js", old_string: "one", new_string: "two",
    }),
    ...Array.from({ length: 3 }, () => ({
      text: "완료했습니다.", finishReason: "stop",
    })),
  ]);
  f.provider.mcpManager.callTool = async () => ({
    isError: true, content: [{ type: "text", text: "File not found" }],
  });
  await f.provider._sendChat("missing.js 수정해줘");
  assert.equal(f.requests.length, 4);
  assert.match(f.messages.find((m) => m.type === "error").text,
    /FAILED edit_file.*File not found/);
});

test("review rejects hallucinated writes at execution, not only schema",
  async () => {
    const f = setup([
      call("write_file", { path: "sample.js", content: "wrong" }),
      call("read_file", { path: "sample.js" }),
      { text: "원문을 검토했습니다.", finishReason: "stop" },
    ]);
    await f.provider._sendChat("코드 리뷰");
    assert.deepEqual(f.executions.map((e) => e.name), ["read_file"]);
    assert.equal(f.logs.find((log) =>
      log.type === "task_tool" && log.tool === "write_file").failed, true);
  });

test("directory listing alone does not count as source review", async () => {
  const f = setup([
    call("list_dir", { path: "." }),
    { text: "어떤 파일을 볼까요?", finishReason: "stop" },
    call("read_file", { path: "sample.js" }),
    { text: "sample.js 검토 결과입니다.", finishReason: "stop" },
  ]);
  await f.provider._sendChat("코드 리뷰");
  assert.equal(f.requests.length, 4);
  assert.equal(f.requests[2].body.tool_choice, "required");
});

test("repeated calls stop instead of looping indefinitely", async () => {
  const f = setup(Array.from({ length: 5 }, () =>
    call("list_dir", { path: "." })));
  await f.provider._sendChat("프로젝트 구조 탐색 후 보고");
  assert.equal(f.executions.length, 3);
  assert.match(f.messages.find((m) => m.type === "error").text,
    /same tool call repeated three times/);
});

test("absent tools are reported, not silently treated as chat", async () => {
  const f = setup([]);
  f.provider.mcpManager.getTools = () => [];
  await f.provider._sendChat("코드 리뷰");
  assert.equal(f.requests.length, 0);
  assert.match(f.messages.find((m) => m.type === "error").text,
    /none are available/);
});

test("empty final text reports actions without claiming verification",
  async () => {
    const f = setup([call("read_file", { path: "sample.js" }),
      { text: "", finishReason: "stop" }]);
    await f.provider._sendChat("코드 리뷰");
    assert.match(f.provider._history.at(-1).content, /OK read_file/);
    assert.match(f.provider._history.at(-1).content, /not verified/);
  });

test("greetings, explanations, and Ask mode do not force execution",
  async () => {
    const f = setup([{ text: "설명입니다.", finishReason: "stop" }]);
    await f.provider._sendChat("코드 리뷰 어떻게 해?");
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].body.tool_choice, "auto");
    const ask = setup([{ text: "설명입니다.", finishReason: "stop" }]);
    ask.provider._currentMode = "ask";
    await ask.provider._sendChat("코드 리뷰");
    assert.equal(ask.requests.length, 1);
    assert.equal(ask.requests[0].body.tools, undefined);
  });

test("cancelled task does not retry or claim completion", async () => {
  const f = setup([{ aborted: true }]);
  await f.provider._sendChat("코드 리뷰");
  assert.equal(f.requests.length, 1);
  assert.equal(f.executions.length, 0);
  assert.equal(f.logs.some((log) => log.type === "task_retry"), false);
});

test("user inspection tasks read real files and do not change them",
  async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agentic-inspect-"));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, "sample.js");
    const original = "module.exports = () => 42;\n";
    fs.writeFileSync(file, original);
    const tools = loadTools(() => ({})).fs;
    for (const request of [
      "프로젝트 구조 탐색 후 보고", "코드 리뷰", "기능점검",
    ]) {
      const f = setup([
        call("list_dir", { path: dir }),
        call("read_file", { path: file }),
        { text: "sample.js: returns 42. Static inspection only.",
          finishReason: "stop" },
      ]);
      f.provider.mcpManager.callTool = tools.handleFsTool;
      await f.provider._sendChat(request);
      const last = f.requests[2].body.messages.at(-1);
      assert.equal(last.role, "tool");
      assert.equal(last.content, original);
      assert.equal(fs.readFileSync(file, "utf8"), original);
      assert.equal(f.messages.some((m) => m.type === "error"), false);
    }
  });

test("no-op edits and failed terminal checks are not execution evidence",
  async () => {
    const execution = new TaskExecution("edit");
    execution.observe("edit_file",
      { path: "sample.js", old_string: "same", new_string: "same" },
      false, "Edited");
    assert.equal(execution.hasExecutionEvidence, false);
    const f = setup([
      call("run_terminal", { command: "failing-test" }),
      ...Array.from({ length: 3 }, () => ({
        text: "Tests passed.", finishReason: "stop",
      })),
    ]);
    f.provider.mcpManager.callTool = async () => ({
      content: [{ type: "text", text: "[exit 1]\nTest failed" }],
    });
    await f.provider._sendChat("기능점검");
    assert.match(f.messages.find((m) => m.type === "error").text,
      /FAILED run_terminal/);
  });

test("different tool calls cannot run beyond the task round limit",
  async () => {
    const f = setup(Array.from({ length: 32 }, (_, n) =>
      call("read_file", { path: "sample-" + n + ".js" })));
    await f.provider._sendChat("코드 리뷰");
    assert.equal(f.requests.length, 30);
    assert.match(f.messages.find((m) => m.type === "error").text,
      /30-round task limit/);
  });

test("local no-op write/edit tools report no change", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "agentic-noop-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "sample.js");
  fs.writeFileSync(file, "original");
  const tools = loadTools(() => ({})).fs;
  for (const [name, args] of [
    ["write_file", { path: file, content: "original" }],
    ["edit_file", {
      path: file, old_string: "original", new_string: "original",
    }],
  ]) {
    const result = await tools.handleFsTool(name, args);
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /No change/);
    assert.equal(fs.readFileSync(file, "utf8"), "original");
  }
});
