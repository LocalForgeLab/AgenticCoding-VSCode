"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
function loadTools(
  payload,
  config = {},
  spawn = undefined,
  responseOptions = () => ({}),
) {
  const cache = new Map();
  const requests = [];
  const network = {
    request(options, onResponse) {
      requests.push(options);
      const request = new EventEmitter();
      request.setTimeout = () => {};
      request.destroy = () => {};
      request.write = (text) => {
        request.body = text;
      };
      request.end = () =>
        queueMicrotask(() => {
          const response = new EventEmitter();
          const metadata = responseOptions(options);
          response.headers = metadata.headers || {};
          response.statusCode = metadata.statusCode || 200;
          onResponse(response);
          if (metadata.aborted) {
            response.emit("aborted");
            return;
          }
          const result = payload(options);
          const text =
            typeof result === "string" || Buffer.isBuffer(result)
              ? result
              : JSON.stringify(result);
          response.emit("data", Buffer.from(text));
          response.emit("end");
        });
      return request;
    },
  };
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const module = { exports: {} };
    cache.set(filename, module);
    vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
      module,
      Buffer,
      TextDecoder,
      URL,
      process,
      require(name) {
        if (name === "vscode")
          return {
            workspace: {
              getConfiguration: () => ({ get: (key) => config[key] }),
            },
          };
        if (name === "http" || name === "https") return network;
        if (name === "child_process" && spawn) return { spawn };
        if (name.startsWith(".")) {
          return load(path.resolve(path.dirname(filename), name + ".js"));
        }
        return require(name);
      },
    });
    return module.exports;
  }
  const root =
    process.env.AGENTIC_TOOLS_PATH || path.join(__dirname, "../../src/tools");
  return {
    requests,
    fs: load(path.join(root, "fs-tools.js")),
    web: load(path.join(root, "web-tools.js")),
    research: load(path.join(root, "research-tools.js")),
  };
}
module.exports = { loadTools };
