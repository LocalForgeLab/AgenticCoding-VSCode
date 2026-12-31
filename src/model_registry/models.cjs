"use strict";

const fs = require("fs");
const path = require("path");

const MANIFEST_PATH = path.join(__dirname, "models.json");
const SERVICES_PATH = path.join(__dirname, "services.json");

function loadServices() {
  return JSON.parse(fs.readFileSync(SERVICES_PATH, "utf8")).services || {};
}

function activePort(model) {
  if (model.active_port !== undefined) return Number(model.active_port);
  const service = model.runtime_group || "amd_gpu_llm";
  return Number(loadServices()[service].active_port);
}

function loadModels() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  if (!Array.isArray(manifest.models)) {
    throw new Error("model manifest 'models' must be an array");
  }
  return manifest.models;
}

function modelsFor(capability) {
  const models = loadModels();
  return capability
    ? models.filter((model) => (model.capabilities || []).includes(capability))
    : models;
}

module.exports = {
  MANIFEST_PATH, loadModels, modelsFor, loadServices, activePort,
};
