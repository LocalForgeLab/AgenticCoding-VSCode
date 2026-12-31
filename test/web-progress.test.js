"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createProvider } = require("./helpers/provider");
const { loadTools } = require("./helpers/tools");
function fixtureFor(answers) {
  const fixture = createProvider(["active-qwen.gguf"], undefined, [
    ...answers.map((answer, index) => ({
      toolCalls: [{
        id: "search" + index,
        type: "function",
        function: {
          name: "web_search",
          arguments: JSON.stringify({ query: "different query " + index }),
        },
      }],
      finishReason: "tool_calls",
    })),
    { text: "Use collected evidence.", finishReason: "stop" },
  ]);
  fixture.provider._currentMode = "agent";
  fixture.provider.mcpManager.getTools = () =>
    ["web_search", "web_fetch", "list_dir"].map((name) => ({
      type: "function",
      function: { name, parameters: { type: "object" } },
    }));
  fixture.provider.mcpManager.callTool = async (name, args) => {
    const index = fixture.executions.length;
    fixture.executions.push({ name, args });
    return answers[index];
  };
  return fixture;
}
function result(text, isError = false) {
  return { isError, content: [{ type: "text", text }] };
}
function lastTools(fixture) {
  return fixture.requests.at(-1).body.tools.map((tool) => tool.function.name);
}
test("changed queries with unchanged sources stop unproductive searching",
  async () => {
    const fixture = fixtureFor(Array.from({ length: 5 }, (_, index) =>
      result("[1] Changed title " + index +
        "\nhttps://example.test/article\nChanged snippet " + index),
    ));
    await fixture.provider._sendChat("Research the article");
    assert.equal(fixture.executions.length, 5);
    assert.deepEqual(lastTools(fixture), ["list_dir"]);
    assert.ok(fixture.messages.some((message) =>
      /without new evidence/.test(message.text || "")));
  });
test("empty searches and failures count as no evidence", async () => {
  const fixture = fixtureFor([
    result("(no results)"),
    result("Search timed out", true),
    result("(no results)"),
    result("Search HTTP 503", true),
  ]);
  await fixture.provider._sendChat("Research the article");
  assert.deepEqual(lastTools(fixture), ["list_dir"]);
});
test("new sources reset the no-progress streak", async () => {
  const fixture = fixtureFor([
    result("[1] First\nhttps://example.test/a"),
    result("(no results)"),
    result("(no results)"),
    result("(no results)"),
    result("[1] New\nhttps://example.test/b"),
    result("(no results)"),
    result("(no results)"),
    result("(no results)"),
  ]);
  await fixture.provider._sendChat("Research the article");
  assert.equal(fixture.executions.length, 8);
  assert.deepEqual(lastTools(fixture),
    ["web_search", "web_fetch", "list_dir"]);
});
test("unknown search responses are not successful empty searches", async () => {
  for (const body of ["", "<body>Service temporarily unavailable</body>"]) {
    const tools = loadTools(() => body);
    const response = await tools.web.handleWebTool("web_search", {
      query: "API docs",
    });
    assert.equal(response.isError, true);
    assert.match(response.content[0].text, /Unrecognized search response/);
  }
  const tools = loadTools(() =>
    '<div class="no-results__message">No results found</div>');
  const response = await tools.web.handleWebTool("web_search", {
    query: "API docs",
  });
  assert.equal(Boolean(response.isError), false);
  assert.equal(response.content[0].text, "(no results)");
});