"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {
  activePort,
} = require("../../src/model_registry/models.cjs");
function createProvider(
  serverModels,
  fetchImpl = globalThis.fetch,
  completions = [],
  config = {},
) {
  const requests = [];
  const messages = [];
  const logs = [];
  const executions = [];
  const filePath =
    process.env.AGENTIC_PROVIDER_PATH ||
    path.join(__dirname, "../../src/provider.js");
  const cache = new Map();
  function loadModule(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const loaded = { exports: {} };
    cache.set(filename, loaded);
    vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
      module: loaded,
      URL,
      AbortController,
      AbortSignal,
      fetch: fetchImpl,
      Buffer,
      console: { error() {} },
      require(name) {
        if (name.startsWith(".")) {
          const relative = path.resolve(path.dirname(filename), name + ".js");
          assert.ok(
            fs.existsSync(relative),
            "Missing relative module: " + name,
          );
        }
        if (name.endsWith("model-registry")) {
          return require("../../src/chat/model-registry");
        }
        if (name.endsWith("youtube")) {
          return require("../../src/tools/web/youtube");
        }
        if (name.endsWith("model-families")) {
          return { getMaxCharsByPort: () => 128000 };
        }
        if (name.endsWith("/stream")) {
          return {
            streamCompletion: async (
              baseUrl,
              apiKey,
              body,
              timeoutMs,
              onDelta,
            ) => {
              const completion = completions[requests.length] || {
                finishReason: "stop",
              };
              requests.push({ baseUrl, body: structuredClone(body) });
              if (completion.text) onDelta(completion.text);
              return { toolCalls: [], aborted: false, ...completion };
            },
          };
        }
        if (
          name === "vscode" ||
          name.endsWith("mcp-manager") ||
          name.endsWith("function-gemma")
        )
          return {};
        if (name.startsWith(".")) {
          return loadModule(path.resolve(path.dirname(filename), name + ".js"));
        }
        return require(name);
      },
    });
    return loaded.exports;
  }
  const provider = Object.create(
    loadModule(filePath).AgenticChatViewProvider.prototype,
  );
  Object.assign(provider, {
    _currentModel: "Exaone-4.5-33B",
    _serverPortOverride: "8054",
    _currentMode: "ask",
    _history: [],
    _context: { workspaceState: { update: async () => {} } },
    _cfg: (key) => ({ baseUrl: "http://127.0.0.1:8038/v1", ...config })[key],
    _postMsg: (message) => messages.push(message),
    _fetchServerModels: async (baseUrl) => {
      assert.equal(
        new URL(baseUrl).port,
        String(activePort({ runtime_group: "amd_gpu_llm" })),
      );
      return serverModels;
    },
    _buildSystemMessages: async () => [],
    _trimHistory: (history) => history,
    _getRuntimeContext: async () => null,
    _logOp: (type, detail) => logs.push({ type, ...detail }),
    mcpManager: {
      _clients: new Map(),
      getTools: () => [
        {
          type: "function",
          function: { name: "list_dir", parameters: { type: "object" } },
        },
      ],
      callTool: async (name, args) => {
        executions.push({ name, args });
        return { content: [{ type: "text", text: "real-file.txt" }] };
      },
    },
  });
  return { provider, requests, messages, logs, executions };
}
module.exports = { createProvider };
