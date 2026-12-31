"use strict";

const vscode = require("vscode");
const path = require("path");
const https = require("https");
const http = require("http");
function detectModel(baseUrl, apiKey) {
  return new Promise((resolve) => {
    const url = new URL(baseUrl + "/models");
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
            resolve(JSON.parse(data).data?.[0]?.id || null);
          } catch {
            resolve(null);
          }
        });
      },
    );
    req.on("error", () => resolve(null));
    req.setTimeout(5000, () => {
      req.destroy();
      resolve(null);
    });
    req.end();
  });
}
function getEmbedding(text, baseUrl, model, apiKey) {
  return new Promise((resolve) => {
    const url = new URL(baseUrl + "/embeddings");
    const lib = url.protocol === "https:" ? https : http;
    const body = JSON.stringify({ input: text, model });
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
        res.setEncoding("utf8");
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data).data?.[0]?.embedding || null);
          } catch {
            resolve(null);
          }
        });
      },
    );
    req.on("error", () => resolve(null));
    req.setTimeout(15000, () => {
      req.destroy();
      resolve(null);
    });
    req.write(body);
    req.end();
  });
}
function cosineSimilarity(a, b) {
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] ** 2;
    nb += b[i] ** 2;
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}
function chunkText(text, chunkChars, overlapChars) {
  const chunks = [];
  let start = 0;
  while (start < text.length) {
    chunks.push(text.slice(start, start + chunkChars));
    start += chunkChars - overlapChars;
  }
  return chunks;
}
async function listTextFiles(folderUri, maxFiles) {
  const textExts = new Set([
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
    ".swift",
    ".kt",
    ".md",
    ".txt",
    ".json",
    ".yaml",
    ".yml",
    ".toml",
    ".html",
    ".css",
    ".scss",
    ".vue",
    ".sh",
    ".bat",
    ".ps1",
  ]);
  const ignoreDirs = new Set([
    "node_modules",
    ".git",
    "dist",
    "build",
    ".vscode",
    "__pycache__",
    ".next",
    ".nuxt",
  ]);
  const result = [];
  const queue = [folderUri];
  while (queue.length && result.length < maxFiles) {
    const dir = queue.shift();
    try {
      const entries = await vscode.workspace.fs.readDirectory(dir);
      for (const [name, type] of entries) {
        if (result.length >= maxFiles) break;
        if (type === vscode.FileType.Directory && !ignoreDirs.has(name)) {
          queue.push(vscode.Uri.joinPath(dir, name));
        } else if (
          type === vscode.FileType.File &&
          textExts.has(path.extname(name).toLowerCase())
        ) {
          result.push(vscode.Uri.joinPath(dir, name));
        }
      }
    } catch (_) {}
  }
  return result;
}
module.exports = {
  detectModel,
  getEmbedding,
  cosineSimilarity,
  chunkText,
  listTextFiles,
};
