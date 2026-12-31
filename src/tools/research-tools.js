"use strict";

const handlers = {
  search_github: require("./research/search-github"),
  search_stackoverflow: require("./research/search-stackoverflow"),
  search_package: require("./research/search-package"),
};
const RESEARCH_TOOL_NAMES = new Set(Object.keys(handlers));
async function handleResearchTool(toolName, args) {
  if (handlers[toolName]) return handlers[toolName](args);
}
module.exports = { handleResearchTool, RESEARCH_TOOL_NAMES };
