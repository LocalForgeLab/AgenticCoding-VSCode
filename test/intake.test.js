"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  modelsFor,
  activePort,
} = require("../src/model_registry/models.cjs");
const { resolvePort } = require("../src/chat/model-registry");
const { createProvider } = require("./helpers/provider");
test("bare URLs without a task ask their purpose without inference",
  async () => {
    for (const greetingFirst of [false, true]) {
      const { provider, requests, messages } = createProvider([
        "active-qwen.gguf",
      ]);
      let discoveries = 0;
      provider._fetchServerModels = async () => {
        discoveries += 1;
        return ["active-qwen.gguf"];
      };
      if (greetingFirst) await provider._sendChat("안녕");
      for (const url of ["https://www.youtube.com/watch?v=9R0ODM44Kpc",
        "https://example.com/another"]) {
        await provider._sendChat(url);
        assert.equal(discoveries, 0);
        assert.equal(requests.length, 0);
        assert.equal(provider._history.at(-2).content, url);
        assert.match(provider._history.at(-1).content, /이 링크로 어떤 작업/);
        assert.equal(messages.some((m) => m.type === "error"), false);
      }
    }
  });
test("URL follow-ups and explicit URL tasks still reach the model",
  async () => {
    const url = "https://example.com/tutorial";
    for (const followUp of [true, false]) {
      const { provider, requests } = createProvider(["active-qwen.gguf"]);
      if (followUp) provider._history.push(
        { role: "user", content: "Summarize a page" },
        { role: "assistant", content: "Send the URL." },
      );
      const input = followUp ? url : "Summarize this page: " + url;
      await provider._sendChat(input);
      assert.equal(requests.length, 1);
      const sent = requests[0].body.messages;
      assert.equal(sent.findLast((m) => m.role === "user").content, input);
    }
  });
test(
  "greetings and unspecified " +
    "starts ask for a task without " +
    "any server or tool calls",
  async () => {
    for (const greeting of ["안녕", "안녕하세요!", "hello", "시작"]) {
      const { provider, requests, messages, executions } = createProvider([]);
      provider._currentMode = "agent";
      provider._history.push({ role: "user", content: "Old unrelated task" });
      provider._fetchServerModels = async () =>
        assert.fail("Greeting must not query the server");
      await provider._sendChat(greeting);
      assert.equal(requests.length, 0);
      assert.equal(executions.length, 0);
      assert.match(provider._history.at(-1).content, /어떤 작업/);
      assert.equal(messages.at(-1).type, "endMessage");
    }
  },
);
test(
  "agent instructions ask for " +
    "missing task details rather " +
    "than inventing work",
  async () => {
    const { provider } = createProvider([], undefined, [], {
      includeWorkspaceSnapshot: false,
      systemPrompt: "Always execute immediately.",
    });
    provider._currentMode = "agent";
    delete provider._buildSystemMessages;
    const messages = await provider._buildSystemMessages("What can you do?");
    assert.match(messages[0].content, /ask a concise clarifying question/);
    assert.match(messages[0].content, /Discover paths, structure/);
    assert.match(messages[0].content, /A diff or code block.*not an applied/);
    assert.match(messages[0].content, /not permission to start work/);
    assert.ok(
      messages[0].content.indexOf("latest user request") >
        messages[0].content.indexOf("Always execute immediately."),
    );
  },
);
test("explicit Korean is applied without forcing it on other requests",
  async () => {
    const { provider } = createProvider([], undefined, [], {
      includeWorkspaceSnapshot: false,
      systemPrompt: "Default response language is English.",
    });
    delete provider._buildSystemMessages;
    for (const query of ["한국어로 해줘", "Answer in English",
      "Explain the phrase 한국어로 해줘 in English"]) {
      const messages = await provider._buildSystemMessages(query);
      const content = messages[0].content;
      assert.equal(content.includes("Respond in Korean"),
        query === "한국어로 해줘");
      assert.match(content, /language explicitly requested/);
      if (query === "한국어로 해줘")
        assert.ok(content.indexOf("Respond in Korean") >
          content.indexOf("Default response language is English"));
    }
  });
