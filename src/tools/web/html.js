"use strict";

const { parseDocument } = require("htmlparser2");
const excluded = new Set([
  "script",
  "style",
  "nav",
  "header",
  "footer",
  "aside",
  "svg",
  "template",
]);
const blocks = new Set([
  "p",
  "div",
  "section",
  "article",
  "main",
  "li",
  "br",
  "pre",
  "tr",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
]);
function findNodes(node, predicate) {
  if (predicate(node)) return [node];
  return (node.children || []).flatMap((child) => findNodes(child, predicate));
}
function textOf(node, pre = false) {
  if (node.type === "text") {
    return pre ? node.data : node.data.replace(/\s+/g, " ");
  }
  if (excluded.has(node.name) || node.attribs?.["aria-hidden"] === "true") {
    return "";
  }
  const text = (node.children || [])
    .map((child) => textOf(child, pre || node.name === "pre"))
    .join("");
  if (!text.trim()) return "";
  return blocks.has(node.name) ? "\n" + text + "\n" : text;
}
function pageContent(html) {
  const document = parseDocument(html);
  const body = findNodes(document, (node) => node.name === "body")[0];
  const root = body || document;
  const posts = findNodes(
    root,
    (node) =>
      node.attribs?.id === "postViewArea" ||
      (node.attribs?.class || "").split(/\s+/).includes("se-main-container"),
  );
  const main = findNodes(
    root,
    (node) =>
      ["main", "article"].includes(node.name) || node.attribs?.role === "main",
  );
  const text = (posts.length ? posts : main.length ? main : [root])
    .map((node) => textOf(node).trim())
    .join("\n\n");
  const title = findNodes(document, (node) => node.name === "title")
    .map((node) => textOf(node).trim())
    .join(" ");
  const frame = findNodes(
    root,
    (node) => node.name === "iframe" && node.attribs?.id === "mainFrame",
  )[0];
  return { text: text.trim(), title, frame: frame?.attribs?.src };
}
function searchResults(html, count) {
  const document = parseDocument(html);
  const hasClass = (node, name) =>
    (node.attribs?.class || "").split(/\s+/).includes(name);
  const results = findNodes(document, (node) => hasClass(node, "result"));
  return results
    .flatMap((result) => {
      const anchor = findNodes(
        result,
        (node) => node.name === "a" && hasClass(node, "result__a"),
      )[0];
      if (!anchor?.attribs?.href) return [];
      const target = new URL(anchor.attribs.href, "https://duckduckgo.com");
      const url = target.searchParams.get("uddg") || target.href;
      if (!/^https?:\/\//i.test(url)) return [];
      const snippet = findNodes(result, (node) =>
        hasClass(node, "result__snippet"),
      )[0];
      return [
        {
          title: textOf(anchor).trim(),
          url,
          snippet: snippet ? textOf(snippet).trim() : "",
        },
      ];
    })
    .slice(0, count);
}
module.exports = { pageContent, searchResults };
