"use strict";

const { spawn } = require("child_process");
const FS_TOOL_NAMES = new Set([
  "read_file",
  "list_dir",
  "write_file",
  "run_terminal",
  "edit_file",
  "grep_files",
  "glob_files",
  "record_task",
  "get_workspace_errors",
]);
async function handleFsTool(toolName, args) {
  if (toolName === "record_task") {
    return require("./fs/record-task").recordTask(args);
  }
  if (toolName === "get_workspace_errors") {
    return require("./fs/diagnostics").getWorkspaceErrors(args);
  }
  if (
    toolName === "read_file" ||
    toolName === "list_dir" ||
    toolName === "write_file"
  ) {
    return require("./fs/file-operations")(toolName, args);
  }
  if (toolName === "run_terminal") {
    return require("./fs/terminal")(toolName, args);
  }
  if (
    toolName === "edit_file" ||
    toolName === "grep_files" ||
    toolName === "glob_files"
  ) {
    return require("./fs/path-tools")(toolName, args);
  }
}
module.exports = { handleFsTool, FS_TOOL_NAMES };
