"use strict";

const WEB_TOOL_NAMES = new Set(["web_search", "web_fetch"]);

/*
── Brave Search 백엔드
──────────────────────────────────────────────────────
*/

async function handleWebTool(toolName, args) {
  if (toolName === "web_search") {
    return require("./web/search")(args);
  }
  if (toolName === "web_fetch") {
    return require("./web/fetch")(args);
  }
}
module.exports = { handleWebTool, WEB_TOOL_NAMES };
