"use strict";

const {
  modelsFor,
  activePort,
} = require("../model_registry/models.cjs");
const MODEL_REGISTRY = [...require("./legacy-models")];
MODEL_REGISTRY.unshift(
  {
    key: "qwen3.5-9b-official-bf16-test",
    port: "8138",
    maxChars: 1000000,
  },
  { key: "qwen3.5-9b", port: "8038", maxChars: 1000000 },
);
for (const model of modelsFor()) {
  for (const alias of model.aliases || []) {
    if (!MODEL_REGISTRY.some((entry) => entry.key === alias)) {
      MODEL_REGISTRY.push({
        key: alias,
        port: String(activePort(model)),
        maxChars: 1000000,
        isVision: (model.capabilities || []).includes("vision"),
      });
    }
  }
}
function normalizeModelName(name) {
  return (name || "")
    .toLowerCase()
    .replace(/gemma4/g, "gemma-4")
    .replace(/qwen25/g, "qwen2.5");
}
function isOfficialQwen35ModelId(name) {
  return /^qwen3\.5-9b(?:$|-official(?:-|$))/.test(
    normalizeModelName(name).trim(),
  );
}
function isMuseGlimmerModelId(name) {
  return /muse[-_]?glimmer/i.test(normalizeModelName(name));
}
function resolvePort(model, baseUrl, portOverride) {
  const norm = normalizeModelName(model);
  if (isOfficialQwen35ModelId(norm)) {
    const url = new URL(baseUrl);
    url.port =
      norm === "qwen3.5-9b-official-bf16-test" ? "8138" : "8038";
    return url.href.replace(/\/$/, "");
  }
  const central = modelsFor().find((entry) =>
    [entry.id, entry.display_name, ...(entry.aliases || [])]
      .filter(Boolean)
      .some((alias) => norm.includes(alias.toLowerCase())),
  );
  if (central) {
    const url = new URL(baseUrl);
    url.port = String(activePort(central));
    return url.href.replace(/\/$/, "");
  }
  const match = MODEL_REGISTRY.find((m) => norm.includes(m.key));
  const url = new URL(baseUrl);
  const targetPort = portOverride || match?.port || url.port;
  const legacyGpuPort =
    (String(targetPort) === "8031" ||
      MODEL_REGISTRY.some((entry) => entry.port === String(targetPort))) &&
    !["8015", "8020", "8005", "8138"].includes(String(targetPort));
  url.port = String(
    legacyGpuPort ? activePort({ runtime_group: "amd_gpu_llm" }) : targetPort,
  );
  return url.href.replace(/\/$/, "");
}
function getMaxChars(model, configDefault) {
  const match = MODEL_REGISTRY.find((m) => model.toLowerCase().includes(m.key));
  if (match && match.maxChars && match.maxChars < configDefault)
    return match.maxChars;
  return configDefault;
}
function isVisionModel(model) {
  const norm = normalizeModelName(model);
  const central = modelsFor().find((entry) =>
    [entry.id, entry.display_name, ...(entry.aliases || [])]
      .filter(Boolean)
      .some((alias) => norm.includes(alias.toLowerCase())),
  );
  if (central) {
    return (central.capabilities || []).includes("vision");
  }
  const match = MODEL_REGISTRY.find((m) => norm.includes(m.key));
  return Boolean(match?.isVision || /vl|vision/i.test(norm));
}
module.exports = {
  MODEL_REGISTRY,
  resolvePort,
  getMaxChars,
  isVisionModel,
  isOfficialQwen35ModelId,
  isMuseGlimmerModelId,
};
