"use strict";

const vscode = require("vscode");
const http = require("http");
const https = require("https");
const { AgenticChatViewProvider } = require("./provider");
const { resolvePort } = require("./chat/model-registry");
const {
  setGlobalStoragePath,
  terminate: terminateBrowserRemote,
} = require("./browser-remote");
let _provider;
let _modelBar;
let _timeoutBar;

/*
── Status bar helpers
────────────────────────────────────────────────────────
*/

function updateModelBar() {
  if (!_modelBar) return;
  const model =
    vscode.workspace.getConfiguration("agenticCoding").get("model") || "—";
  _modelBar.text = "$(circuit-board) " + model;
  _modelBar.tooltip = "Local model: " + model + "\nClick to change";
}
function fetchModels(baseUrl, apiKey) {
  return new Promise((resolve) => {
    let url;
    try {
      url = new URL(baseUrl + "/models");
    } catch {
      return resolve([]);
    }
    const lib = url.protocol === "https:" ? https : http;
    const req = lib.request(
      {
        hostname: url.hostname,
        port: url.port || (url.protocol === "https:" ? 443 : 80),
        path: url.pathname,
        method: "GET",
        headers: apiKey ? { Authorization: "Bearer " + apiKey } : {},
      },
      (res) => {
        res.setEncoding("utf8");
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve(
              (JSON.parse(data).data || []).map((m) => m.id).filter(Boolean),
            );
          } catch {
            resolve([]);
          }
        });
      },
    );
    req.on("error", () => resolve([]));
    req.setTimeout(5000, () => {
      req.destroy();
      resolve([]);
    });
    req.end();
  });
}
async function selectModel() {
  const cfg = vscode.workspace.getConfiguration("agenticCoding");
  const apiKey = cfg.get("apiKey") || "";
  const current = cfg.get("model") || "";
  const baseUrl = resolvePort(
    current,
    (cfg.get("baseUrl") || "http://127.0.0.1:8038/v1").replace(/\/$/, ""),
  );
  _modelBar.text = "$(circuit-board) $(loading~spin)";
  const serverModels = await fetchModels(baseUrl, apiKey);
  const items = serverModels.map((id) => ({
    label: id,
    description: id === current ? "current" : "",
    picked: id === current,
  }));
  items.push({ label: "$(edit) Enter model name manually…", description: "" });
  updateModelBar();
  const pick = await vscode.window.showQuickPick(items, {
    placeHolder: serverModels.length
      ? "Models from " + baseUrl
      : "Server unreachable — enter name manually",
    title: "Select Local Model",
    matchOnDescription: true,
  });
  if (!pick) return;
  let newModel;
  if (pick.label.startsWith("$(edit)")) {
    newModel = await vscode.window.showInputBox({
      prompt: "Model name to send to the API",
      value: current,
      placeHolder: "e.g. qwen2.5-72b-instruct",
    });
  } else {
    newModel = pick.label;
  }
  if (newModel && newModel !== current) {
    await cfg
      .update("model", newModel, vscode.ConfigurationTarget.Workspace)
      .then(undefined, () =>
        cfg.update("model", newModel, vscode.ConfigurationTarget.Global),
      );
    updateModelBar();
  }
}
function updateTimeoutBar() {
  if (!_timeoutBar) return;
  const ms =
    vscode.workspace
      .getConfiguration("agenticCoding")
      .get("requestTimeoutMs") ?? 300000;
  const mins = Math.round(ms / 60000);
  _timeoutBar.text = "⏱ " + mins + "m";
  _timeoutBar.tooltip = "Request timeout: " + mins + " min\nClick to change";
}
async function setRequestTimeout() {
  const cfg = vscode.workspace.getConfiguration("agenticCoding");
  const current = cfg.get("requestTimeoutMs") ?? 300000;
  const presets = [
    { label: "5 min", value: 300000 },
    { label: "15 min", value: 900000 },
    { label: "30 min", value: 1800000 },
    { label: "1 hour", value: 3600000 },
    { label: "2 hours", value: 7200000 },
    { label: "$(edit) Custom (ms)…", value: -1 },
  ].map((p) => ({
    ...p,
    description: p.value === current ? "current" : "",
    picked: p.value === current,
  }));
  const pick = await vscode.window.showQuickPick(presets, {
    placeHolder:
      "Current: " + Math.round(current / 60000) + " min (" + current + " ms)",
    title: "Set Request Timeout",
  });
  if (!pick) return;
  let newMs;
  if (pick.value === -1) {
    const input = await vscode.window.showInputBox({
      prompt: "Timeout in milliseconds",
      value: String(current),
      validateInput: (v) =>
        isNaN(Number(v)) || Number(v) < 10000
          ? "10000 ms (10s) 이상 입력하세요"
          : null,
    });
    if (!input) return;
    newMs = Number(input);
  } else {
    newMs = pick.value;
  }
  await cfg.update(
    "requestTimeoutMs",
    newMs,
    vscode.ConfigurationTarget.Global,
  );
  updateTimeoutBar();
}

/*

──────────────────────────────────────────────────────────
*/

function activate(context) {
  _provider = new AgenticChatViewProvider(context);
  const provider = _provider;

  // Status bar model selector
  _modelBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    200,
  );
  _modelBar.command = "agenticCoding.selectModel";
  updateModelBar();
  _modelBar.show();
  context.subscriptions.push(_modelBar);

  // Status bar timeout selector
  _timeoutBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    199,
  );
  _timeoutBar.command = "agenticCoding.setRequestTimeout";
  updateTimeoutBar();
  _timeoutBar.show();
  context.subscriptions.push(_timeoutBar);
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (
        e.affectsConfiguration("agenticCoding.model") ||
        e.affectsConfiguration("agenticCoding.baseUrl")
      ) {
        updateModelBar();
        provider.refreshModels();
      }
      if (e.affectsConfiguration("agenticCoding.requestTimeoutMs")) {
        updateTimeoutBar();
      }
    }),
  );
  context.subscriptions.push(
    vscode.commands.registerCommand("agenticCoding.selectModel", selectModel),
  );
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "agenticCoding.setRequestTimeout",
      setRequestTimeout,
    ),
  );
  setGlobalStoragePath(context.globalStorageUri?.fsPath || "");
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      "agenticCoding.chatView",
      provider,
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );
  const focusChat = () =>
    vscode.commands.executeCommand("agenticCoding.chatView.focus");
  const reg = (id, fn) =>
    context.subscriptions.push(
      vscode.commands.registerCommand(id, async () => {
        await fn();
        await focusChat();
      }),
    );
  reg("agenticCoding.focusChat", () => focusChat());
  reg("agenticCoding.newChat", () => {
    provider.resetConversation();
  });
  reg("agenticCoding.insertSelection", () =>
    provider.insertSelectionIntoDraft(),
  );
  reg("agenticCoding.insertCurrentFile", () =>
    provider.insertCurrentFileIntoDraft(),
  );
  reg("agenticCoding.exportSession", () => provider.exportSession());
  reg("agenticCoding.copyLastDiff", () => provider.copyLastDiff());
  reg("agenticCoding.saveLastDiff", () => provider.saveLastDiff());
  reg("agenticCoding.applyLastPatch", () => provider.applyLastPatch());
  reg("agenticCoding.openLastPatch", () => provider.openLastPatch());
  reg("agenticCoding.revealPatchesFolder", () =>
    provider.revealPatchesFolder(),
  );
  reg("agenticCoding.openLastPatchTarget", () =>
    provider.openLastPatchTarget(),
  );
  reg("agenticCoding.reviewLastPatchPair", () =>
    provider.reviewLastPatchPair(),
  );
  reg("agenticCoding.jumpToPatchHunk", () => provider.jumpToPatchHunk());
  reg("agenticCoding.saveReviewNote", () => provider.saveReviewNote(""));
  reg("agenticCoding.compareLastPatch", () => provider.compareLastPatch());
  reg("agenticCoding.insertHunkReviewTemplate", () =>
    provider.insertHunkReviewTemplate(),
  );
  reg("agenticCoding.insertReviewStatusTag", () =>
    provider.insertReviewStatusTag(),
  );
  reg("agenticCoding.continueResponse", () => provider.continueLastResponse());
}
function deactivate() {
  _provider?.mcpManager?.disconnectAll().catch(() => {});
  terminateBrowserRemote();
}
module.exports = { activate, deactivate };
