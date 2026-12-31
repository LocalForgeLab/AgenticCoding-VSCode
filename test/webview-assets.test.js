"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Module = require("node:module");
const postcss = require("postcss");
const { parse } = require("parse5");
const { loadWebviewAssets } = require("../src/utils/webview-assets");
const directory = path.join(__dirname, "../media");
for (const [name, marker, extraStyles, extraScripts] of [
  ["chat", "", ["chat-approvals"], ["chat-approvals"]],
]) {
  test(
    name + " injects complete CSS and JS without replacement expansion",
    () => {
      const css = fs.readFileSync(path.join(directory, name + ".css"), "utf8");
      const js = fs.readFileSync(path.join(directory, name + ".js"), "utf8");
      const html = loadWebviewAssets(
        directory,
        name,
        marker,
        extraStyles,
        extraScripts,
      );
      assert.ok(html.includes(css));
      for (const extra of extraStyles) {
        const text = fs.readFileSync(
          path.join(directory, extra + ".css"),
          "utf8",
        );
        assert.ok(html.includes(text));
        postcss.parse(text);
      }
      assert.ok(html.includes(js));
      for (const extra of extraScripts) {
        const text = fs.readFileSync(
          path.join(directory, extra + ".js"),
          "utf8",
        );
        assert.ok(html.includes(text));
        new vm.Script(text);
      }
      assert.ok(!html.includes("/*INJECT_"));
      new vm.Script(js);
      postcss.parse(css);
      const scripts = [];
      function visit(node) {
        if (node.tagName === "script") {
          scripts.push(
            (node.childNodes || []).map((child) => child.value).join(""),
          );
        }
        for (const child of node.childNodes || []) visit(child);
      }
      visit(parse(html));
      const normalized = js.replace(/\r\n?/g, "\n");
      assert.ok(scripts.some((script) => script.includes(normalized)));
      for (const script of scripts) new vm.Script(script);
    },
  );
}
test("helper GUI references its extracted local assets", () => {
  const base = path.join(__dirname, "../src/helper-agent");
  const html = fs.readFileSync(path.join(base, "gui.html"), "utf8");
  assert.match(html, /href="gui.css"/);
  assert.match(html, /src="gui.js"/);
  new vm.Script(fs.readFileSync(path.join(base, "gui.js"), "utf8"));
  postcss.parse(fs.readFileSync(path.join(base, "gui.css"), "utf8"));
});
test("real provider initializes and supplies the chat webview", () => {
  const originalLoad = Module._load;
  const vscode = {
    workspace: { getConfiguration: () => ({ get: () => undefined }) },
  };
  Module._load = function (name, parent, isMain) {
    if (name === "vscode") return vscode;
    return originalLoad.call(this, name, parent, isMain);
  };
  try {
    const filename =
      process.env.AGENTIC_PROVIDER_PATH ||
      path.join(__dirname, "../src/provider.js");
    const { AgenticChatViewProvider } = require(filename);
    const provider = new AgenticChatViewProvider({
      workspaceState: {
        get: (key, fallback) => fallback,
        update: () => {},
      },
      extensionUri: { fsPath: path.resolve(path.dirname(filename), "..") },
    });
    let receiver;
    const webview = {
      html: "",
      options: {},
      onDidReceiveMessage: (callback) => {
        receiver = callback;
      },
      postMessage: () => true,
    };
    provider.resolveWebviewView({ webview });
    assert.equal(webview.options.enableScripts, true);
    assert.match(webview.html, /<textarea[\s\S]*?\bid="draft"/);
    assert.match(webview.html, /id="send"/);
    assert.match(webview.html, /<button\s+id="stop"[\s\S]*?disabled/);
    assert.match(webview.html, /onclick="stopGeneration\(\)"/);
    assert.match(webview.html, /window\.renderToolApproval/);
    assert.ok(!webview.html.includes("INJECT_"));
    assert.equal(typeof receiver, "function");
  } finally {
    Module._load = originalLoad;
  }
});
