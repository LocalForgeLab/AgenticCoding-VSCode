"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  isOfficialQwen35ModelId,
  resolvePort,
} = require("../src/chat/model-registry");
const { createProvider } = require("./helpers/provider");

test("official Qwen3.5 IDs are routed to their CUDA endpoints", () => {
  assert.equal(
    resolvePort("Qwen3.5-9B", "http://127.0.0.1:8038/v1", "8054"),
    "http://127.0.0.1:8038/v1",
  );
  assert.equal(
    resolvePort(
      "Qwen3.5-9B-official-bf16-test",
      "http://127.0.0.1:8038/v1",
      "8038",
    ),
    "http://127.0.0.1:8138/v1",
  );
});

test("only official Qwen3.5 IDs disable thinking", () => {
  assert.equal(isOfficialQwen35ModelId("Qwen3.5-9B"), true);
  assert.equal(
    isOfficialQwen35ModelId("Qwen3.5-9B-official-bf16-test"),
    true,
  );
  assert.equal(
    isOfficialQwen35ModelId(
      "Qwen3.5-9B-Uncensored-HauhauCS-Aggressive-Q8_0.gguf",
    ),
    false,
  );
  assert.equal(isOfficialQwen35ModelId("Qwen3-VL-8B"), false);
});

test(
  "official CUDA request preserves server ID and disables thinking",
  async () => {
    const model = "Qwen3.5-9B";
    const { provider, requests } = createProvider([model]);
    provider._currentModel = model;
    provider._serverPortOverride = null;

    await provider._sendChat("Explain this project");

    assert.equal(requests.length, 1);
    assert.equal(requests[0].baseUrl, "http://127.0.0.1:8038/v1");
    assert.equal(requests[0].body.model, model);
    assert.deepEqual(requests[0].body.chat_template_kwargs, {
      enable_thinking: false,
    });
  },
);

test("local Qwen3.5 GGUF requests retain their existing payload", async () => {
  const model = "Qwen3.5-9B-Uncensored-" +
    "HauhauCS-Aggressive-Q8_0.gguf";
  const { provider, requests } = createProvider([model]);
  provider._currentModel = model;
  provider._serverPortOverride = null;

  await provider._sendChat("Explain this project");

  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.model, model);
  assert.equal("chat_template_kwargs" in requests[0].body, false);
});
