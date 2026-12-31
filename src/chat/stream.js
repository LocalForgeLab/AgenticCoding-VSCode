"use strict";

const http = require("node:http");
const https = require("node:https");
const { RepetitionGuard } = require("./repetition-guard");
function openStream(url, headers, payload, signal) {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "POST",
        headers: {
          ...headers,
          Connection: "close",
          "Content-Length": Buffer.byteLength(payload),
        },
        signal,
      },
      (res) => {
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 300,
          status: res.statusCode,
          body: res,
          async text() {
            const chunks = [];
            for await (const c of res) chunks.push(c);
            return Buffer.concat(chunks).toString("utf8");
          },
        });
      },
    );
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}
async function streamCompletion(
  baseUrl,
  apiKey,
  body,
  timeoutMs,
  onDelta,
  signal,
) {
  if (signal?.aborted) return { toolCalls: [], aborted: true };
  const url = new URL(baseUrl.replace(/\/$/, "") + "/chat/completions");
  const timeoutController = new AbortController();
  const requestSignal = signal
    ? AbortSignal.any([signal, timeoutController.signal])
    : timeoutController.signal;
  const toolCallsMap = {};
  let finishReason = null;
  let usage = null;
  let repetitionStopped = false;
  const repetition = new RepetitionGuard();
  let timer;
  const resetTimeout = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () =>
        timeoutController.abort(
          new Error("Request timed out after " + timeoutMs + "ms"),
        ),
      timeoutMs,
    );
  };
  const processLine = (line) => {
    if (!line.startsWith("data:")) return;
    const data = line.slice(5).trim();
    if (!data || data === "[DONE]") return;
    const parsed = JSON.parse(data);
    if (parsed.error) {
      const message = parsed.error.message || parsed.error;
      throw new Error(
        "Stream error (" +
          url.href +
          "): " +
          (typeof message === "string" ? message : JSON.stringify(message)),
      );
    }
    if (parsed.usage) usage = parsed.usage;
    const choice = parsed.choices?.[0];
    if (choice?.finish_reason != null) finishReason = choice.finish_reason;
    const delta = choice?.delta;
    if (!delta) return;
    if (delta.content) {
      onDelta(delta.content);
      if (repetition.push(delta.content)) {
        repetitionStopped = true;
        timeoutController.abort();
        throw new Error("Repetitive output detected");
      }
    }
    for (const toolCall of delta.tool_calls || []) {
      const index = toolCall.index ?? 0;
      if (!toolCallsMap[index]) {
        toolCallsMap[index] = {
          id: "",
          type: "function",
          function: { name: "", arguments: "" },
        };
      }
      if (toolCall.id) toolCallsMap[index].id += toolCall.id;
      if (toolCall.function?.name)
        toolCallsMap[index].function.name += toolCall.function.name;
      if (toolCall.function?.arguments)
        toolCallsMap[index].function.arguments += toolCall.function.arguments;
    }
  };
  try {
    resetTimeout();
    const headers = {
      "Content-Type": "application/json",
      ...(apiKey ? { Authorization: "Bearer " + apiKey } : {}),
    };
    const payload = JSON.stringify(body);
    const isElectron =
      typeof process !== "undefined" && Boolean(process.versions?.electron);
    const useNodeHttp =
      isElectron ||
      typeof fetch !== "function" ||
      String(fetch).includes("[native code]");
    const response = useNodeHttp
      ? await openStream(url, headers, payload, requestSignal)
      : await fetch(url, {
          method: "POST",
          headers,
          body: payload,
          signal: requestSignal,
        });
    if (!response.ok) {
      const errorData = await response.text();
      let message = errorData.slice(0, 200);
      try {
        const parsed = JSON.parse(errorData);
        const detail =
          parsed.error?.message ||
          parsed.error ||
          parsed.message ||
          "Request failed";
        message = typeof detail === "string" ? detail : JSON.stringify(detail);
      } catch (_) {}
      throw new Error(
        "HTTP " + response.status + " (" + url.href + "): " + message,
      );
    }
    if (!response.body) throw new Error("Empty stream (" + url.href + ")");
    const decoder = new TextDecoder();
    let buffer = "";
    for await (const chunk of response.body) {
      resetTimeout();
      buffer += decoder.decode(chunk, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) processLine(line);
    }
    buffer += decoder.decode();
    if (buffer.trim()) processLine(buffer);
    return {
      toolCalls: Object.values(toolCallsMap).filter(
        (toolCall) => toolCall.function.name,
      ),
      aborted: false,
      finishReason,
      usage,
    };
  } catch (error) {
    if (signal?.aborted) return { toolCalls: [], aborted: true };
    if (repetitionStopped) {
      return {
        toolCalls: [], aborted: false, finishReason: "repetition", usage,
      };
    }
    if (
      timeoutController.signal.aborted &&
      timeoutController.signal.reason
    ) {
      throw timeoutController.signal.reason;
    }
    if (error.message.includes(url.href)) throw error;
    throw new Error(
      "Chat transport (" +
        url.href +
        "): " +
        error.message +
        (error.cause?.code ? " [" + error.cause.code + "]" : ""),
      { cause: error },
    );
  } finally {
    clearTimeout(timer);
  }
}
module.exports = { streamCompletion };
