"use strict";

const { createHash } = require("node:crypto");
function observeWebResult(state, name, text, isError) {
  state.webEvidence ??= new Set();
  const evidence = [];
  if (!isError && text.trim() && text.trim() !== "(no results)") {
    if (name === "web_search") {
      for (const match of text.matchAll(/^\s*(https?:\/\/\S+)\s*$/gm)) {
        try {
          const url = new URL(match[1]);
          url.hash = "";
          evidence.push("source:" + url.href);
        } catch {}
      }
    }
    if (!evidence.length) {
      evidence.push(name + ":" +
        createHash("sha256").update(text.trim()).digest("hex"));
    }
  }
  const progressed = evidence.some((key) => !state.webEvidence.has(key));
  for (const key of evidence) state.webEvidence.add(key);
  state.webNoProgress = progressed ? 0 : (state.webNoProgress || 0) + 1;
  if (state.webNoProgress < 4) return false;
  state.webStopped = true;
  return true;
}
module.exports = { observeWebResult };