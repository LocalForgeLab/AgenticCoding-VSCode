"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const path = require("node:path");
const guardPath = process.env.AGENTIC_STREAM_PATH
  ? path.join(path.dirname(process.env.AGENTIC_STREAM_PATH),
    "repetition-guard.js")
  : "../src/chat/repetition-guard";
const { RepetitionGuard, REPETITION_NOTICE } = require(guardPath);
const scenario = "Let me think of possible scenarios where someone might " +
  "need help with their code.";
const project = "For example, maybe they need to create a new project but " +
  "can't because they don't have a project name.";
const task = "Or maybe they need help with a task that involves code, " +
  "like using a tool, or maybe they need to create a new project, " +
  "or set up a form, or handle a website's errors.";
const excerpt = [
  "errors.", scenario,
  "Since I can't ask them directly, perhaps I should consider common " +
    "issues people face when working with code.",
  scenario, project, task,
  "Let me think of possible scenarios where someone might need assistance.",
  "Since the user hasn't provided any specific details, perhaps I should " +
    "think of common scenarios where someone might need help with their code.",
  scenario, project,
  task.split(", or set up")[0] + ",",
].join(" ");
function detects(text) {
  const guard = new RepetitionGuard();
  return text.match(/[\s\S]{1,13}/g).some((chunk) => guard.push(chunk));
}
test("varying linking prose cannot hide repeated thinking sentences", () => {
  assert.equal(detects(excerpt), true);
});
test("one repeated question with changing answers is not a loop", () => {
  const answers = [
    "Validate the build with the existing lint command.",
    "Confirm the server returns the currently loaded model identifier.",
    "Preserve the original conversation while compacting the request.",
    "Cancel pending approvals before clearing the active chat view.",
    "Verify the response body contains paired source URLs and snippets.",
    "Update the selected model after receiving the discovery response.",
  ];
  assert.equal(detects(answers.map((answer) => scenario + " " + answer)
    .join(" ")), false);
});
test("two quoted comparison passages and fenced data remain usable", () => {
  assert.equal(detects([scenario, project, task].join(" ").repeat(2)), false);
  assert.equal(detects("```text\n" + excerpt.repeat(4) + "\n```"), false);
});
test("Korean retry preserves saved output without recycling failed prose",
  async () => {
    const { createProvider } = require("./helpers/provider");
    const { provider, requests } = createProvider(["active-qwen.gguf"],
      undefined, [
        { text: excerpt, finishReason: "repetition" },
        { text: "한국어 응답", finishReason: "stop" },
      ], { includeWorkspaceSnapshot: false });
    provider._currentMode = "agent";
    delete provider._buildSystemMessages;
    await provider._sendChat("Explain this project");
    const savedOutput = provider._history[1].content;
    await provider._sendChat("한국어로 해줘");
    assert.equal(requests.length, 2);
    assert.equal(provider._history[1].content, savedOutput);
    const sent = requests[1].body.messages;
    const previous = sent.find((m) => m.role === "assistant");
    assert.equal(previous.content.includes(scenario), false);
    assert.match(previous.content, /interrupted|중단/);
    assert.equal(sent.findLast((m) => m.role === "user").content,
      "한국어로 해줘");
    assert.ok(sent.some((m) => m.role === "user" &&
      m.content === "Explain this project"));
    assert.match(sent.find((m) => m.role === "system").content,
      /Respond in Korean/);
  });
test("history cleanup preserves user quotes and attachments", () => {
  const { createProvider } = require("./helpers/provider");
  const { provider } = createProvider([]);
  const history = [
    { role: "user", content: [{ type: "text", text: "Actual task" },
      { type: "image_url", image_url: {
        url: "data:image/png;base64,aA==",
      } }] },
    { role: "assistant", content: "A useful response" },
    { role: "user", content: REPETITION_NOTICE },
    { role: "assistant", content: excerpt + REPETITION_NOTICE },
  ];
  provider._history = history;
  const cleaned = provider._getRequestHistory();
  assert.notEqual(cleaned, history);
  for (let index = 0; index < 3; index++)
    assert.equal(cleaned[index], history[index]);
  assert.notEqual(cleaned[3], history[3]);
  assert.equal(history[3].content, excerpt + REPETITION_NOTICE);
});