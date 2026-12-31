"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const postcss = require("postcss");
const { parse } = require("parse5");
function filesIn(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const name = path.join(directory, entry.name);
    return entry.isDirectory() ? filesIn(name) : [name];
  });
}
function checkHtml(name, text) {
  const document = parse(text);
  function visit(node) {
    const content = (node.childNodes || [])
      .filter((child) => child.nodeName === "#text")
      .map((child) => child.value)
      .join("");
    if (node.tagName === "script" && content.trim()) {
      new vm.Script(content, { filename: name + ":script" });
    }
    if (node.tagName === "style") {
      postcss.parse(content, { from: name + ":style" });
    }
    for (const child of node.childNodes || []) visit(child);
    if (node.content) visit(node.content);
  }
  visit(document);
}
const files = ["src", "media", "test", "scripts"].flatMap(filesIn);
files.push("cleaner.js", "eslint.config.cjs");
let failures = 0;
let checked = 0;
for (const name of files.filter((file) => /\.(js|cjs|css|html)$/.test(file))) {
  if (!fs.existsSync(name)) continue;
  checked += 1;
  const text = fs.readFileSync(name, "utf8");
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines.at(-1) === "") lines.pop();
  if (lines.length > 300) {
    console.error(name + ": " + lines.length + " lines (maximum 300)");
    failures += 1;
  }
  lines.forEach((line, index) => {
    const width = Array.from(line).length;
    if (width <= 80) return;
    console.error(name + ":" + (index + 1) + ": " + width + " columns");
    failures += 1;
  });
  try {
    if (/\.(js|cjs)$/.test(name)) new vm.Script(text, { filename: name });
    if (name.endsWith(".css")) postcss.parse(text, { from: name });
    if (name.endsWith(".html")) checkHtml(name, text);
  } catch (error) {
    console.error(name + ": " + error.message);
    failures += 1;
  }
}
console.log(checked + " files checked; " + failures + " violations.");
process.exitCode = failures ? 1 : 0;
