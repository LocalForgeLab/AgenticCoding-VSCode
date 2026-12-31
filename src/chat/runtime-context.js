"use strict";

const http = require("node:http");
const https = require("node:https");
const { compactContext, contextSize } = require("./context-budget");

function conservativeTokens(messages, tools) {
  const serialized = JSON.stringify({ messages, tools }, (key, value) =>
    key === "image_url" && typeof value?.url === "string"
      ? { url: "x".repeat(8192) }
      : value,
  );
  return Buffer.byteLength(serialized, "utf8");
}

async function serverJson(runtime, route, body, signal) {
  const url = runtime.root + route;
  const isElectron =
    typeof process !== "undefined" && Boolean(process.versions?.electron);
  const useNodeHttp =
    isElectron ||
    typeof fetch !== "function" ||
    String(fetch).includes("[native code]");
  if (!useNodeHttp) {
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: runtime.headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    });
    if (!response.ok) throw new Error("Context API HTTP " + response.status);
    return response.json();
  }
  const payload = body ? JSON.stringify(body) : null;
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const mod = target.protocol === "https:" ? https : http;
    const headers = {
      ...runtime.headers,
      Connection: "close",
      ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
    };
    const req = mod.request(
      target,
      { method: body ? "POST" : "GET", headers, timeout: 10000, signal },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          text += chunk;
        });
        res.on("end", () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error("Context API HTTP " + res.statusCode));
            return;
          }
          try {
            resolve(JSON.parse(text));
          } catch (err) {
            reject(err);
          }
        });
      },
    );
    req.on("timeout", () => req.destroy(new Error("Context API timeout")));
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function vllmRuntime(runtime, signal) {
  const listed = await serverJson(runtime, "/v1/models", null, signal);
  const capacity = (listed.data || [])
    .map((model) => model.max_model_len)
    .find((value) => Number.isInteger(value) && value >= 2);
  if (!capacity) return null;
  runtime.capacity = capacity;
  runtime.kind = "vllm";
  return runtime;
}

async function getRuntimeContext(baseUrl, apiKey, signal) {
  const runtime = {
    root: baseUrl.replace(/\/v1\/?$/, ""),
    headers: {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: "Bearer " + apiKey } : {}),
    },
    exact: true,
    kind: "llama.cpp",
  };
  try {
    const props = await serverJson(runtime, "/props", null, signal);
    const capacity = props.default_generation_settings?.n_ctx;
    if (!Number.isInteger(capacity) || capacity < 2) return null;
    runtime.capacity = capacity;
    if (props.modalities && typeof props.modalities.vision === "boolean") {
      runtime.vision = props.modalities.vision;
    }
    return runtime;
  } catch (error) {
    if (signal.aborted) throw error;
  }
  // vLLM has no /props; its /v1/models reports max_model_len instead.
  try {
    return await vllmRuntime(runtime, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    return null;
  }
}

async function exactTokens(runtime, messages, tools, model, signal) {
  const chat = {
    model,
    messages,
    ...(tools.length ? { tools, tool_choice: "auto" } : {}),
    add_generation_prompt: true,
  };
  if (runtime.kind === "vllm") {
    const result = await serverJson(runtime, "/tokenize", chat, signal);
    if (!Number.isInteger(result.count)) throw new Error("No token count");
    return result.count;
  }
  const template = await serverJson(runtime, "/apply-template", chat, signal);
  if (typeof template.prompt !== "string") throw new Error("No template");
  const result = await serverJson(
    runtime,
    "/tokenize",
    {
      content: template.prompt,
      add_special: false,
      parse_special: true,
    },
    signal,
  );
  if (!Array.isArray(result.tokens) || !result.tokens.every(Number.isInteger))
    throw new Error("No token count");
  return result.tokens.length;
}

async function inputTokens(runtime, messages, tools, model, signal) {
  const images = messages.some(
    (message) =>
      Array.isArray(message.content) &&
      message.content.some((item) => item.type === "image_url"),
  );
  if (!runtime.exact || images) {
    return { count: conservativeTokens(messages, tools), exact: false };
  }
  try {
    const count = await exactTokens(runtime, messages, tools, model, signal);
    return { count, exact: true };
  } catch (error) {
    if (signal.aborted) throw error;
    runtime.exact = false;
    return { count: conservativeTokens(messages, tools), exact: false };
  }
}

async function prepareContext({
  messages,
  tools,
  maxChars,
  maxTokens,
  runtime,
  model,
  signal,
  task,
}) {
  const result = compactContext(messages, tools, maxChars, task, !runtime);
  if (!runtime) return { ...result, maxTokens, exact: false, capacity: null };
  const margin = Math.max(
    1,
    Math.min(256, Math.floor(runtime.capacity * 0.05)),
  );
  const reserve = Math.min(maxTokens, Math.floor(runtime.capacity / 2));
  const target = runtime.capacity - reserve - margin;
  let input = await inputTokens(runtime, messages, tools, model, signal);
  for (let attempt = 0; input.count > target && attempt < 4; attempt++) {
    const current = contextSize(messages, tools);
    const smaller = Math.max(
      1,
      Math.floor(((current * target) / input.count) * 0.9),
    );
    const trimmed = compactContext(messages, tools, smaller, task, false);
    result.removed += trimmed.removed;
    if (!trimmed.removed) break;
    input = await inputTokens(runtime, messages, tools, model, signal);
  }
  let shortened = 0;
  while (input.count > target || contextSize(messages, tools) > maxChars) {
    const largest = messages
      .filter((message) => message.role === "tool" &&
        typeof message.content === "string" && message.content.length > 512)
      .sort((a, b) => b.content.length - a.content.length)[0];
    if (!largest) break;
    const notice =
      "\n[Tool output shortened to fit context. This is an incomplete " +
      "excerpt, not the complete result. Read the needed file ranges with " +
      "offset/limit or rerun a narrower read-only query. Do not repeat " +
      "writes or commands with side effects just to recover output.]";
    const keep = Math.max(0, Math.floor(largest.content.length / 2) -
      notice.length);
    largest.content = largest.content.slice(0, keep) + notice;
    shortened++;
    input = await inputTokens(runtime, messages, tools, model, signal);
  }
  const available = runtime.capacity - input.count - margin;
  if (available < 1 || contextSize(messages, tools) > maxChars) {
    throw new Error(
      "Runtime context is full after safe compaction. " +
        "No oversized request was sent. Current task and tool arguments " +
        "were not truncated; narrow attached context or use a checkpoint.",
    );
  }
  return {
    ...result,
    shortened,
    size: contextSize(messages, tools),
    maxTokens: Math.min(maxTokens, available),
    inputTokens: input.count,
    capacity: runtime.capacity,
    exact: input.exact,
  };
}

module.exports = { getRuntimeContext, prepareContext };
