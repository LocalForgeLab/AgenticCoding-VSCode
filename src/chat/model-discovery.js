"use strict";

const http = require("node:http");
const https = require("node:https");
const { resolvePort } = require("./model-registry");
const { MODEL_FAMILIES } = require("./model-families");
// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀
const USE_MODEL_FAMILIES = true;
const actions = {
  _publishModels(models, current, baseUrl) {
    const activeModel = models.includes(current) ? current : models[0] || "";
    const port = new URL(baseUrl).port;
    if (activeModel) {
      this._currentModel = activeModel;
      this._serverPortOverride = port;
      this._context.workspaceState.update("chatModel", activeModel);
    }
    this._postMsg({
      type: "updateModels",
      models,
      onlinePorts: models.length ? [port] : [],
      pinnedModels: [],
      current: activeModel,
    });
  },
  async _fetchAndSendModels() {
    let baseUrl = (this._cfg("baseUrl") || "http://127.0.0.1:8038/v1").replace(
      /\/$/,
      "",
    );
    const apiKey = this._cfg("apiKey") || "";
    const current = this._currentModel || this._cfg("model") || "";
    if (USE_MODEL_FAMILIES) {
      baseUrl = resolvePort(current, baseUrl, this._serverPortOverride);
      let models;
      try {
        models = await this._fetchServerModels(baseUrl, apiKey);
      } catch (error) {
        console.error(
          "[AgenticCoding] Model discovery failed:",
          error.stack || error,
        );
        this._postMsg({ type: "error", text: error.message });
        this._postMsg({
          type: "updateModels",
          models: [],
          onlinePorts: [],
          pinnedModels: [],
          current: "",
        });
        return;
      }
      this._publishModels(models, current, baseUrl);
      return;
    }
    const onlineModels = new Set();
    const onlinePorts = new Set();
    const scanPorts = [
      ":8037",
      ":8039",
      ":8041",
      ":8044",
      ":8045",
      ":8047",
      ":8048",
      ":8049",
      ":8051",
      ":8052",
      ":8053",
      ":8054",
      ":8055",
      ":8057",
      ":8058",
      ":8059",
      ":8062",
      ":8034",
      ":8033",
      ":8032",
      ":8035",
      ":8036",
      ":8038",
      ":8015",
      ":8001",
      ":8005",
      ":8050",
    ];
    await Promise.all(
      scanPorts.map(async (port) => {
        const altUrl = baseUrl.replace(/:[0-9]+/, port);
        if (altUrl === baseUrl) return;
        const m = await this._fetchServerModels(altUrl, apiKey);
        if (m.length > 0) {
          onlinePorts.add(port.slice(1)); // "8052"
          m.forEach((id) => onlineModels.add(id));
        }
      }),
    );
    const models = [...onlineModels].sort((a, b) =>
      a.toLowerCase().localeCompare(b.toLowerCase()),
    );
    const pinnedModels = USE_MODEL_FAMILIES
      ? MODEL_FAMILIES.map((f) => ({ label: f.label, port: f.port }))
      : require("./model-presets");
    this._postMsg({
      type: "updateModels",
      models,
      onlinePorts: [...onlinePorts],
      pinnedModels,
      current,
    });
  },
  refreshModels() {
    this._fetchAndSendModels().catch(() => {});
  },
  async _fetchServerModels(baseUrl, apiKey) {
    const url = baseUrl.replace(/\/$/, "") + "/models";
    const isElectron =
      typeof process !== "undefined" && Boolean(process.versions?.electron);
    const useNodeHttp =
      isElectron ||
      typeof fetch !== "function" ||
      String(fetch).includes("[native code]");
    try {
      let parsed;
      if (useNodeHttp) {
        parsed = await new Promise((resolve, reject) => {
          const target = new URL(url);
          const mod = target.protocol === "https:" ? https : http;
          const headers = {
            Connection: "close",
            ...(apiKey ? { Authorization: "Bearer " + apiKey } : {}),
          };
          const req = mod.request(target, { headers, timeout: 5000 }, (res) => {
            let body = "";
            res.setEncoding("utf8");
            res.on("data", (chunk) => {
              body += chunk;
            });
            res.on("end", () => {
              if (res.statusCode < 200 || res.statusCode >= 300) {
                reject(
                  new Error(
                    "HTTP " + res.statusCode + ": " + body.slice(0, 200),
                  ),
                );
                return;
              }
              try {
                resolve(JSON.parse(body));
              } catch (err) {
                reject(err);
              }
            });
          });
          req.on("timeout", () => req.destroy(new Error("Request timed out")));
          req.on("error", reject);
          req.end();
        });
      } else {
        const response = await fetch(url, {
          headers: apiKey ? { Authorization: "Bearer " + apiKey } : {},
          signal: AbortSignal.timeout(5000),
        });
        if (!response.ok)
          throw new Error(
            "HTTP " +
              response.status +
              ": " +
              (await response.text()).slice(0, 200),
          );
        parsed = await response.json();
      }
      const entries = Array.isArray(parsed.data)
        ? parsed.data
        : Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed.models)
            ? parsed.models
            : [];
      return [
        ...new Set(
          entries
            .map((model) =>
              typeof model === "string"
                ? model
                : model.id || model.name || model.model,
            )
            .filter((id) => typeof id === "string" && id.length > 0),
        ),
      ].sort((first, second) => first.localeCompare(second));
    } catch (error) {
      throw new Error(
        "Model discovery failed (" +
          url +
          "): " +
          error.message +
          (error.cause?.code ? " [" + error.cause.code + "]" : ""),
        { cause: error },
      );
    }
  },

  /*
  ── Core chat
  ──────────────────────────────────────────────────────────
  */
};
module.exports = actions;
