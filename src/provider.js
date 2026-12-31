"use strict";

const { loadWebviewAssets } = require("./utils/webview-assets");
const vscode = require("vscode");
const path = require("path");
const fs = require("fs");
const { McpManager } = require("./mcp/mcp-manager");

// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀

const { FunctionGemmaHelper } = require("./helper-agent/function-gemma");
class AgenticChatViewProvider {
  constructor(context) {
    this._context = context;
    this._view = null;
    this._history = context.workspaceState.get("chatHistory", []);
    this._currentModel = context.workspaceState.get("chatModel", null);
    this._lastAssistantText = "";
    this._lastPatchPath = null;
    this._streaming = false;
    this._patchesDir = null;
    this._logPath = null;
    this._currentMode = "agent";
    this._serverPortOverride = null;
    context.workspaceState.update("chatPort", undefined);
    this._abortController = null;
    this._pendingApprovals = new Map();
    this._approvalCounter = 0;
    this.mcpManager = new McpManager();
    this.helperAgent = new FunctionGemmaHelper((key) => this._cfg(key));
    const storagePath = context.globalStorageUri?.fsPath;
    if (storagePath) {
      this._patchesDir = path.join(storagePath, "patches");
      this._logPath = path.join(storagePath, "operations.jsonl");
      try {
        fs.mkdirSync(this._patchesDir, { recursive: true });
      } catch (_) {}
    }
  }
  resolveWebviewView(webviewView) {
    this._view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = this._getWebviewHtml();
    webviewView.webview.onDidReceiveMessage((msg) =>
      this._handleWebviewMessage(msg),
    );
    const servers = this._cfg("mcpServers") || [];
    if (servers.length) {
      this.mcpManager
        .connectAll(servers)
        .catch((e) => console.error("[AgenticCoding] MCP init error:", e));
    }
  }
  _cfg(key) {
    return vscode.workspace.getConfiguration("agenticCoding").get(key);
  }
  _postMsg(msg) {
    try {
      this._view?.webview.postMessage(msg);
    } catch (_) {}
  }
  _getWebviewHtml() {
    const mediaDir = path.join(this._context.extensionUri.fsPath, "media");
    try {
      return loadWebviewAssets(
        mediaDir,
        "chat",
        "",
        ["chat-approvals"],
        ["chat-image-drop", "chat-approvals"],
      );
    } catch (e) {
      return (
        "<html><body " +
        "style='color:red;padding:12px'>c" +
        "hat.html not found: " +
        e.message +
        "</body></html>"
      );
    }
  }

  /*
  ── Message handling
  ─────────────────────────────────────────────────────────
  */

  async _handleWebviewMessage(msg) {
    switch (msg.type) {
      case "sendMessage":
        if (!this._streaming) await this._sendChat(msg.text);
        break;
      case "newChat":
        this._cancelPendingApprovals();
        this.resetConversation();
        break;
      case "continueResponse":
        if (!this._streaming) await this.continueLastResponse();
        break;
      case "copyLastDiff":
        await this.copyLastDiff();
        break;
      case "saveLastDiff":
        await this.saveLastDiff();
        break;
      case "addFileContext":
        await this._addFileContext();
        break;
      case "attachImage": {
        const {
          saveImageDataUrl,
          formatImageAttachment,
        } = require("./chat/image-handler");
        const savedPath = saveImageDataUrl(msg.dataUrl);
        if (savedPath) {
          this._postMsg({
            type: "setDraft",
            text: formatImageAttachment(savedPath),
          });
        }
        break;
      }
      case "getModels":
        await this._fetchAndSendModels();
        break;
      case "setModel":
        this._currentModel = msg.model;
        this._serverPortOverride = msg.port || null;
        this._context.workspaceState.update("chatModel", msg.model);
        vscode.workspace
          .getConfiguration("agenticCoding")
          .update("model", msg.model, vscode.ConfigurationTarget.Workspace)
          .then(undefined, () =>
            vscode.workspace
              .getConfiguration("agenticCoding")
              .update("model", msg.model, vscode.ConfigurationTarget.Global),
          );
        break;
      case "stopGeneration":
        if (this._abortController) this._abortController.abort();
        require("./tools/fs/terminal").killActiveTerminals();
        this._cancelPendingApprovals();
        break;
      case "toolApproval": {
        const pending = this._pendingApprovals.get(msg.queueId);
        if (pending) pending.resolve(msg.approved === true);
        break;
      }
      case "setServerPort":
        this._serverPortOverride = msg.port || null;
        break;
      case "setMode":
        this._currentMode = msg.mode;
        break;
      case "openTimeoutSettings":
        vscode.commands.executeCommand("agenticCoding.setRequestTimeout");
        break;
    }
  }
  _isProtectedTool(toolName) {
    const BUILTINS = new Set([
      "read_file",
      "write_file",
      "edit_file",
      "list_dir",
      "run_terminal",
      "grep_files",
      "glob_files",
      "record_task",
      "get_workspace_errors",
      "web_search",
      "web_fetch",
      "search_github",
      "search_stackoverflow",
      "search_package",
    ]);
    if (BUILTINS.has(toolName)) return false;
    const lower = toolName.toLowerCase();
    return (
      lower.includes("save") ||
      lower.includes("edit") ||
      lower.includes("update") ||
      lower.includes("delete") ||
      lower.includes("approve") ||
      lower.includes("modify") ||
      lower.includes("create")
    );
  }
  _cancelPendingApprovals() {
    for (const pending of this._pendingApprovals.values()) {
      pending.resolve(false);
    }
  }

  /*
  ── File context & models
  ────────────────────────────────────────────────────
  */

  /*
  ── Operation log
  ──────────────────────────────────────────────────────────
  */

  _logOp(type, data) {
    if (!this._cfg("enableOperationLog") || !this._logPath) return;
    try {
      fs.appendFileSync(
        this._logPath,
        JSON.stringify(
          Object.assign({ ts: new Date().toISOString(), type }, data),
        ) + "\n",
        "utf8",
      );
    } catch (_) {}
  }
}
Object.assign(
  AgenticChatViewProvider.prototype,
  require("./chat/model-discovery"),
  require("./chat/request"),
  require("./chat/prompts"),
  require("./chat/workspace-context"),
  require("./rag/workspace-rag"),
  require("./chat/session"),
  require("./patch/actions"),
  require("./patch/navigation"),
  require("./patch/review"),
  require("./chat/rounds"),
  require("./chat/continuation"),
  require("./chat/tool-recovery"),
  require("./chat/tool-execution"),
);
module.exports = { AgenticChatViewProvider };
