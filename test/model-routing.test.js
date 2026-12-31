"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  modelsFor,
  activePort,
} = require("../src/model_registry/models.cjs");
const { resolvePort } = require("../src/chat/model-registry");
const { createProvider } = require("./helpers/provider");
test(
  "central model identifiers and " +
    "labels override obsolete " +
    "dropdown ports",
  () => {
    for (const model of modelsFor()) {
      for (const name of [
        model.id,
        model.display_name,
        ...(model.aliases || []),
      ].filter(Boolean)) {
        const result = new URL(
          resolvePort(name, "http://127.0.0.1:8038/v1", "8054"),
        );
        assert.equal(result.port, String(activePort(model)), name);
      }
    }
  },
);
test("central routing supports base URLs without explicit ports", () => {
  const model = modelsFor()[0];
  const result = new URL(resolvePort(model.id, "http://localhost/v1", "8054"));
  assert.equal(result.port, String(activePort(model)));
  assert.equal(result.pathname, "/v1");
});
test("unregistered servers retain explicit port overrides", () => {
  assert.equal(
    resolvePort("custom-local-model", "http://127.0.0.1:8038/v1", "9001"),
    "http://127.0.0.1:9001/v1",
  );
});
test("legacy EXAONE labels use the shared GPU port", () => {
  for (const name of ["Exaone-3.5-7B", "Exaone-4.5-33B", "Exaone-Deep-7.8B"]) {
    const result = new URL(
      resolvePort(name, "http://127.0.0.1:8031/v1", "8054"),
    );
    assert.equal(
      result.port,
      String(activePort({ runtime_group: "amd_gpu_llm" })),
    );
  }
});
test("dedicated translation services retain their ports", () => {
  assert.equal(
    new URL(resolvePort("madlad", "http://127.0.0.1:8038/v1")).port,
    "8015",
  );
});
test("legacy 8031 base url redirects to active GPU port", () => {
  assert.equal(
    resolvePort("Gemma4-26B Uncensored", "http://127.0.0.1:8031/v1", null),
    "http://127.0.0.1:8038/v1",
  );
  assert.equal(
    resolvePort("unregistered-legacy-model", "http://127.0.0.1:8031/v1", null),
    "http://127.0.0.1:8038/v1",
  );
});
test(
  "model discovery replaces stale " +
    "labels without scanning legacy " +
    "ports",
  async () => {
    const { provider, messages } = createProvider(["active-qwen.gguf"]);
    await provider._fetchAndSendModels();
    assert.equal(provider._currentModel, "active-qwen.gguf");
    assert.equal(messages[0].current, "active-qwen.gguf");
    assert.equal(messages[0].pinnedModels.length, 0);
  },
);
test(
  "chat requests use the actual " +
    "server model ID instead of an " +
    "old label",
  async () => {
    const { provider, requests, messages } = createProvider([
      "active-qwen.gguf",
    ]);
    await provider._sendChat("Explain this project");
    assert.equal(requests.length, 1);
    assert.equal(requests[0].body.model, "active-qwen.gguf");
    assert.equal(provider._currentModel, "active-qwen.gguf");
    const displayed = messages.find((m) => m.type === "updateModels");
    assert.equal(displayed.current, requests[0].body.model);
    assert.deepEqual(displayed.models, ["active-qwen.gguf"]);
    assert.deepEqual(Array.from(displayed.onlinePorts), ["8038"]);
    assert.equal(
      messages.some((message) => message.type === "error"),
      false,
    );
  },
);
test(
  "unreachable models fail before " + "changing conversation history",
  async () => {
    const { provider, requests, messages } = createProvider([]);
    await provider._sendChat("Explain this project");
    assert.equal(requests.length, 0);
    assert.equal(provider._history.length, 0);
    assert.match(
      messages.find((message) => message.type === "error").text,
      /No active model found/,
    );
    assert.equal(provider._streaming, false);
  },
);
test(
  "real model discovery uses fetch " +
    "and accepts OpenAI and native " +
    "model lists",
  async () => {
    for (const payload of [
      { data: [{ id: "active.gguf" }] },
      { models: [{ name: "active.gguf" }] },
    ]) {
      const { provider } = createProvider([], async (url, options) => {
        assert.equal(url, "http://127.0.0.1:8038/v1/models");
        assert.equal(options.headers.Authorization, "Bearer test-key");
        return new Response(JSON.stringify(payload), { status: 200 });
      });
      delete provider._fetchServerModels;
      assert.equal(
        (
          await provider._fetchServerModels(
            "http://127.0.0.1:8038/v1",
            "test-key",
          )
        )[0],
        "active.gguf",
      );
    }
  },
);
test(
  "model discovery preserves " +
    "transport errors rather than " +
    "returning an empty list",
  async () => {
    const { provider } = createProvider([], async () => {
      throw new Error("transport probe", { cause: { code: "ECONNREFUSED" } });
    });
    delete provider._fetchServerModels;
    await assert.rejects(
      provider._fetchServerModels("http://127.0.0.1:8038/v1", ""),
      /Model discovery failed .*transport probe.*ECONNREFUSED/,
    );
  },
);
test("model discovery preserves invalid JSON and HTTP failures", async () => {
  for (const response of [
    new Response("invalid", { status: 200 }),
    new Response("server unavailable", { status: 503 }),
  ]) {
    const { provider } = createProvider([], async () => response);
    delete provider._fetchServerModels;
    await assert.rejects(
      provider._fetchServerModels("http://127.0.0.1:8038/v1", ""),
      /Model discovery failed/,
    );
  }
});
