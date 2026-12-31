"use strict";

const fs = require("node:fs");
const path = require("node:path");
function loadWebviewAssets(
  directory,
  name,
  marker = "",
  extraStyles = [],
  extraScripts = [],
) {
  const html = fs.readFileSync(path.join(directory, name + ".html"), "utf8");
  const css = [...extraStyles, name]
    .map((style) =>
      fs.readFileSync(path.join(directory, style + ".css"), "utf8"),
    )
    .join("\n");
  const js = [...extraScripts, name]
    .map((script) =>
      fs.readFileSync(path.join(directory, script + ".js"), "utf8"),
    )
    .join("\n");
  const prefix = marker ? marker + "_" : "";
  return html
    .replace("/*INJECT_" + prefix + "CSS*/", () => css)
    .replace("/*INJECT_" + prefix + "JS*/", () => js);
}
module.exports = { loadWebviewAssets };
