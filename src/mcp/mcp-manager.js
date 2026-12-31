"use strict";

const { getBuiltinToolDefs } = require("./tool-defs");
const { handleFsTool, FS_TOOL_NAMES } = require("../tools/fs-tools");
const { handleWebTool, WEB_TOOL_NAMES } = require("../tools/web-tools");
const {
  handleResearchTool,
  RESEARCH_TOOL_NAMES,
} = require("../tools/research-tools");
class McpManager {
  constructor() {
    this._clients = new Map();
    this._reconnecting = new Set();
  }
  async connectAll(configs) {
    await Promise.allSettled(configs.map((c) => this.connect(c)));
  }
  async connect(config) {
    const name = config.name;
    if (this._reconnecting.has(name)) return;
    try {
      let Client;
      try {
        ({ Client } = require("@modelcontextprotocol/sdk/client/index.js"));
      } catch {
        ({ Client } = require("@modelcontextprotocol/sdk/client"));
      }
      const client = new Client({ name: "agentic-coding", version: "0.0.1" });
      let transport;
      if (config.transport === "stdio") {
        let StdioClientTransport;
        try {
          ({
            StdioClientTransport,
          } = require("@modelcontextprotocol/sdk/client/stdio.js"));
        } catch {
          ({
            StdioClientTransport,
          } = require("@modelcontextprotocol/sdk/client/stdio"));
        }
        transport = new StdioClientTransport({
          command: config.command,
          args: config.args || [],
          env: Object.assign({}, process.env, config.env || {}),
          cwd: config.cwd,
        });
        transport.onclose = () => {
          console.warn(
            "[AgenticCoding] MCP " +
              `${name}` +
              " transport closed. Attempting re" +
              "connect...",
          );
          this._handleDisconnect(config);
        };
        transport.onerror = (err) =>
          console.error(`[AgenticCoding] MCP ${name} transport error:`, err);
      } else if (config.transport === "http") {
        let StreamableHTTPClientTransport;
        try {
          ({
            StreamableHTTPClientTransport,
          } = require("@modelcontextprotocol/sdk/client/streamableHttp.js"));
        } catch {
          ({
            StreamableHTTPClientTransport,
          } = require("@modelcontextprotocol/sdk/client/streamableHttp"));
        }
        transport = new StreamableHTTPClientTransport(new URL(config.url));
      } else {
        throw new Error("Unknown MCP transport: " + config.transport);
      }
      await client.connect(transport);
      const { tools } = await client.listTools();
      this._clients.set(name, { client, tools: tools || [], config });
      this._reconnecting.delete(name);
      console.log(
        "[AgenticCoding] MCP connected: " +
          name +
          " (" +
          (tools || []).length +
          " tools)",
      );
    } catch (e) {
      console.error(
        "[AgenticCoding] MCP connect failed for " + name + ":",
        e.message,
      );
      this._handleDisconnect(config);
    }
  }
  _handleDisconnect(config) {
    const name = config.name;
    if (this._reconnecting.has(name)) return;
    this._reconnecting.add(name);
    this._clients.delete(name);
    setTimeout(() => {
      this._reconnecting.delete(name);
      this.connect(config).catch(() => {});
    }, 5000);
  }
  async disconnectAll() {
    for (const [, { client }] of this._clients) {
      try {
        await client.close();
      } catch (_) {}
    }
    this._clients.clear();
  }
  getTools() {
    const tools = [];
    for (const [serverName, { tools: serverTools }] of this._clients) {
      for (const t of serverTools) {
        tools.push({
          type: "function",
          function: {
            name: "mcp__" + serverName + "__" + t.name,
            description: t.description || "",
            parameters: t.inputSchema || { type: "object", properties: {} },
          },
        });
      }
    }
    tools.push(...getBuiltinToolDefs());
    return tools;
  }
  async callTool(toolName, args) {
    if (FS_TOOL_NAMES.has(toolName)) return handleFsTool(toolName, args);
    if (WEB_TOOL_NAMES.has(toolName)) return handleWebTool(toolName, args);
    if (RESEARCH_TOOL_NAMES.has(toolName))
      return handleResearchTool(toolName, args);
    const parts = toolName.split("__");
    if (parts.length < 3 || parts[0] !== "mcp")
      throw new Error("Invalid MCP tool name: " + toolName);
    const serverName = parts[1];
    const actualTool = parts.slice(2).join("__");
    const entry = this._clients.get(serverName);
    if (!entry) throw new Error("MCP server not connected: " + serverName);
    return entry.client.callTool({ name: actualTool, arguments: args });
  }
}
module.exports = { McpManager };
