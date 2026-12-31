"use strict";

const vscode = require("vscode");
const http = require("http");
const https = require("https");

/*
*
* Helper class for FunctionGemma-270M integration.
* Handles intent classification, query rewriting, and
context compression.

*/
class FunctionGemmaHelper {
  constructor(configProvider) {
    this._cfg = configProvider;
  }

  /**
   * Classifies user intent into Ask, Design, or Agent.
   */
  async classifyIntent(userMsg) {
    const baseUrl = (
      this._cfg("helperBaseUrl") || "http://127.0.0.1:8005/v1"
    ).replace(/\/$/, "");
    const model = this._cfg("helperModel") || "functiongemma-270m";
    const apiKey = this._cfg("helperApiKey") || "";
    const prompt =
      "Classify the following user " +
      "request into one of these " +
      "categories:\n- ASK: General " +
      "questions, explanations, or " +
      "code analysis.\n- DESIGN: " +
      "High-level planning, " +
      "architecture, or file structure " +
      "design.\n- AGENT: Tasks " +
      "requiring code modification, " +
      "file creation, or command " +
      "execution.\n\nOutput ONLY the " +
      "category name (ASK, DESIGN, or " +
      'AGENT).\nRequest: "' +
      `${userMsg}` +
      '"';
    const result = await this._chat(baseUrl, apiKey, model, prompt, 10);
    const upper = (result || "AGENT").trim().toUpperCase();
    if (upper.includes("ASK")) return "ask";
    if (upper.includes("DESIGN")) return "design";
    return "agent";
  }

  /*
   *
   * Rewrites user query into a dense retrieval query for RAG.
   */
  async rewriteQuery(query) {
    const baseUrl = (
      this._cfg("helperBaseUrl") || "http://127.0.0.1:8005/v1"
    ).replace(/\/$/, "");
    const model = this._cfg("helperModel") || "functiongemma-270m";
    const apiKey = this._cfg("helperApiKey") || "";
    const prompt =
      "Rewrite this request into a " +
      "concise list of keywords and " +
      "technical concepts for code " +
      'search: "' +
      `${query}` +
      '"';
    return await this._chat(baseUrl, apiKey, model, prompt, 128);
  }

  /**
   * Compresses RAG context into concise notes.
   */
  async compressContext(contextText) {
    const baseUrl = (
      this._cfg("helperBaseUrl") || "http://127.0.0.1:8005/v1"
    ).replace(/\/$/, "");
    const model = this._cfg("helperModel") || "functiongemma-270m";
    const apiKey = this._cfg("helperApiKey") || "";
    const prompt =
      "Summarize the following code " +
      "snippets into concise technical " +
      "notes. Focus on API signatures " +
      "and key logic:\n\n" +
      `${contextText}` +
      "";
    return await this._chat(baseUrl, apiKey, model, prompt, 512);
  }
  _chat(baseUrl, apiKey, model, userMsg, maxTokens) {
    return new Promise((resolve) => {
      let url;
      try {
        url = new URL(baseUrl + "/chat/completions");
      } catch {
        return resolve(null);
      }
      const lib = url.protocol === "https:" ? https : http;
      const body = JSON.stringify({
        model,
        messages: [{ role: "user", content: userMsg }],
        max_tokens: maxTokens,
        temperature: 0.1,
        stream: false,
      });
      const req = lib.request(
        {
          hostname: url.hostname,
          port: url.port || (url.protocol === "https:" ? 443 : 80),
          path: url.pathname,
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(body),
            ...(apiKey ? { Authorization: "Bearer " + apiKey } : {}),
          },
        },
        (res) => {
          let data = "";
          res.on("data", (c) => (data += c));
          res.on("end", () => {
            try {
              resolve(JSON.parse(data).choices?.[0]?.message?.content || null);
            } catch {
              resolve(null);
            }
          });
        },
      );
      req.on("error", () => resolve(null));
      req.setTimeout(10000, () => {
        req.destroy();
        resolve(null);
      });
      req.write(body);
      req.end();
    });
  }
}
module.exports = { FunctionGemmaHelper };
