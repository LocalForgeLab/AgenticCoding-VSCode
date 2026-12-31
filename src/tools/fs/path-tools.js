"use strict";

const vscode = require("vscode");
const path = require("path");
const fs = require("fs");
const { spawn } = require("child_process");
async function handleTool(toolName, args) {
  const wsRoot =
    vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || process.cwd();
  const resolvePath = (p) =>
    p ? (path.isAbsolute(p) ? p : path.join(wsRoot, p)) : wsRoot;
  const IGNORE_DIRS = new Set([
    "node_modules",
    ".git",
    "dist",
    "build",
    "__pycache__",
    ".venv",
    ".next",
  ]);
  const TEXT_EXTS = new Set([
    ".js",
    ".ts",
    ".jsx",
    ".tsx",
    ".py",
    ".go",
    ".rs",
    ".java",
    ".c",
    ".cpp",
    ".h",
    ".cs",
    ".rb",
    ".php",
    ".md",
    ".txt",
    ".json",
    ".yaml",
    ".yml",
    ".toml",
    ".html",
    ".css",
    ".vue",
    ".sh",
    ".bat",
    ".ps1",
  ]);
  function matchGlob(relPath, pat) {
    const s = relPath.replace(/\\/g, "/");
    const r = pat
      .replace(/\\/g, "/")
      .replace(/[.+^${}()|[\]]/g, "\\$&")
      .replace(/\*\*\//g, "(.+/)?")
      .replace(/\*\*/g, ".+")
      .replace(/\*/g, "[^/]*")
      .replace(/\?/g, "[^/]");
    return new RegExp("^" + r + "$").test(s);
  }
  if (toolName === "edit_file") {
    const fullPath = resolvePath(args.path);
    try {
      const content = fs.readFileSync(fullPath, "utf8");
      if (!content.includes(args.old_string))
        return {
          isError: true,
          content: [
            { type: "text", text: "old_string not found in: " + fullPath },
          ],
        };
      const updated = content.replace(args.old_string, args.new_string);
      if (updated === content)
        return {
          isError: true,
          content: [{ type: "text", text: "No change in: " + fullPath }],
        };
      fs.writeFileSync(fullPath, updated, "utf8");
      return { content: [{ type: "text", text: "Edited: " + fullPath }] };
    } catch (e) {
      return {
        isError: true,
        content: [{ type: "text", text: "edit_file error: " + e.message }],
      };
    }
  }
  if (toolName === "grep_files") {
    const searchRoot = resolvePath(args.path);
    const results = [];
    let rx;
    try {
      rx = new RegExp(args.pattern);
    } catch {
      rx = new RegExp(args.pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    }
    function walkGrep(dir, depth) {
      if (depth > 8 || results.length >= 100) return;
      try {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (results.length >= 100) break;
          const fp = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (!IGNORE_DIRS.has(entry.name)) walkGrep(fp, depth + 1);
          } else if (TEXT_EXTS.has(path.extname(entry.name).toLowerCase())) {
            const rel = path.relative(searchRoot, fp).replace(/\\/g, "/");
            if (args.glob && !matchGlob(rel, args.glob)) continue;
            try {
              fs.readFileSync(fp, "utf8")
                .split("\n")
                .forEach((line, i) => {
                  if (results.length < 100 && rx.test(line))
                    results.push(`${rel}:${i + 1}: ${line.trim()}`);
                });
            } catch (_) {}
          }
        }
      } catch (_) {}
    }
    walkGrep(searchRoot, 0);
    return {
      content: [{ type: "text", text: results.join("\n") || "(no matches)" }],
    };
  }
  if (toolName === "glob_files") {
    const baseDir = resolvePath(args.path);
    const results = [];
    function walkGlob(dir, depth) {
      if (depth > 10 || results.length >= 500) return;
      try {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const fp = path.join(dir, entry.name);
          const rel = path.relative(baseDir, fp).replace(/\\/g, "/");
          if (entry.isDirectory()) {
            if (!IGNORE_DIRS.has(entry.name)) walkGlob(fp, depth + 1);
          } else if (matchGlob(rel, args.pattern)) results.push(rel);
        }
      } catch (_) {}
    }
    walkGlob(baseDir, 0);
    return {
      content: [
        { type: "text", text: results.join("\n") || "(no files found)" },
      ],
    };
  }
}
module.exports = handleTool;
