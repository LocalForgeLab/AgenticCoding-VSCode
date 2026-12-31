"use strict";

const {
  modelsFor,
  activePort,
} = require("../model_registry/models.cjs");

/*
── 포트 패밀리 정의
─────────────────────────────────────────────────────────
*/
// 각 포트는 하나의 모델 패밀리를 대표한다.
// 어떤 양자화 bat 파일이 해당 포트에서 실행 중이든 동일하게 연결된다.
// 새 모델 추가 시 이 파일만 수정하면 됨.
const MODEL_FAMILIES = [
  /*
── Gemma4 26B
──────────────────────────────────────────────────────────
*/
  {
    label: "Gemma4-26B Standard Vision",
    port: "8038",
    maxChars: 1000000,
    isVision: true,
  },
  {
    label: "Gemma4-26B Uncensored",
    port: "8049",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── Gemma4 31B
  ──────────────────────────────────────────────────────────
  */,
  {
    label: "Gemma4-31B (UD / DECKARD-HERETIC Unc)",
    port: "8045",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── Gemma4 12B
  ──────────────────────────────────────────────────────────
  */,
  {
    label: "Gemma4-12B UD / Obliterated",
    port: "8034",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── Gemma4 4B / E4B
  ────────────────────────────────────────────────────────
  */,
  { label: "Gemma4-4B", port: "8033", maxChars: 32768, isVision: true },
  {
    label: "HyperCLOVAX-Omni-8B",
    port: "8055",
    maxChars: 65536,
    isVision: true,
  },
  {
    label: "Gemma4-E4B Uncensored",
    port: "8064",
    maxChars: 32768,
    isVision: true,
  } /*
  ── Qwen3.6-35B
  ──────────────────────────────────────────────────────────
  */,
  {
    label: "Qwen3.6-35B-A3B (Vision)",
    port: "8041",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── Qwen3.8-27B UD
  ─────────────────────────────────────────────────────────
  */,
  {
    label: "Qwen3.8-27B UD (Vision)",
    port: "8060",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── Qwen3.6-27B
  ──────────────────────────────────────────────────────────
  */,
  {
    label: "Qwen3.6-27B Uncensored",
    port: "8057",
    maxChars: 1000000,
    isVision: true,
  },
  {
    label: "Qwen3.6-VL-REAP-26B",
    port: "8042",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── Qwen3-VL-32B
  ──────────────────────────────────────────────────────────
  */,
  {
    label: "Qwen3-VL-32B UD",
    port: "8046",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── Qwen3-VL-8B
  ──────────────────────────────────────────────────────────
  */,
  { label: "Qwen3-VL-8B", port: "8039", maxChars: 1000000, isVision: true },
  {
    label: "Qwen3-VL-8B Uncensored",
    port: "8048",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── Qwen3.5-9B
  ──────────────────────────────────────────────────────────
  */,
  { label: "Qwen3.5-9B Uncensored", port: "8047", maxChars: 1000000 },
  {
    label: "Qwen3.5-VL-9B / UD",
    port: "8044",
    maxChars: 1000000,
    isVision: true,
  },
  { label: "Qwen3.5-35B Uncensored", port: "8056", maxChars: 1000000 },
  {
    label: "HyperCLOVAX-Vision-3B",
    port: "8065",
    maxChars: 32768,
    isVision: true,
  } /*
  ── Qwen2.5
  ──────────────────────────────────────────────────────────
  */,
  { label: "Qwen2.5-Coder-14B", port: "8037", maxChars: 1000000 },
  { label: "Qwen2.5-VL-72B", port: "8043", maxChars: 1000000, isVision: true },
  { label: "Qwen2-VL-7B", port: "8038", maxChars: 1000000, isVision: true } /*
  ── EXAONE
  ──────────────────────────────────────────────────────────
  */,
  { label: "Exaone-3.5-7B", port: "8053", maxChars: 32000 },
  { label: "Exaone-4.5-33B", port: "8054", maxChars: 262144, isVision: true },
  {
    label: "HyperCLOVAX-Think-32B (Thinking)",
    port: "2054",
    maxChars: 60000,
    isVision: true,
  },
  {
    label: "EEVE-10.8B / Bllossom-Vision-8B / Exaone-Deep-32B",
    port: "8058",
    maxChars: 32768,
    isVision: true,
  },
  { label: "Exaone-Deep-7.8B", port: "8059", maxChars: 32768 } /*
  ── Qwopus3.6-27B-Coder-MTP
  ────────────────────────────────────────────────
  */,
  {
    label: "Qwopus3.6-27B-Coder-MTP",
    port: "8062",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── 한국어 특화
  ──────────────────────────────────────────────────────────
  */,
  {
    label: "Bllossom-3B (한국어)",
    port: "8052",
    maxChars: 8000,
    noTools: true,
  },
  { label: "Bonsai-8B", port: "8051", maxChars: 8000 },
  { label: "FunctionGemma-270M", port: "8005", maxChars: 4096 } /*
  ── 기타
  ──────────────────────────────────────────────────────────
  */,
  { label: "Hermes-3-Llama-3.1-8B (로컬)", port: "8036", maxChars: 32000 },
  { label: "InternVL3-8B", port: "8035", maxChars: 8000, isVision: true },
  { label: "FastContext-1.0-4B", port: "8066", maxChars: 150000 },
  { label: "MADLAD-10B", port: "8015", maxChars: 1500 },
  { label: "NLLB-3.3B (번역)", port: "8020", maxChars: 4000 },
  { label: "DiffusionGemma-26B", port: "8063", maxChars: 4096 },
  /*
── 예비 슬롯
──────────────────────────────────────────────────────────
*/
  // 포트 8050은 향후 GPU 확장 시 "2번째 모델 동시 실행"용으로 비워둔 자리.
  // 사용법: 새 모델의 bat을 --port 8050으로 띄우고, 아래 주석을 해제 후
  // label만 그 모델 이름으로 바꾸면 드롭다운에 즉시 노출됨.
  // { label: "(예비) 두번째 모델", port: "8050", maxChars: 1000000 },
];
for (const model of modelsFor()) {
  if (!MODEL_FAMILIES.some((family) => family.label === model.display_name)) {
    MODEL_FAMILIES.push({
      label: model.display_name,
      port: String(activePort(model)),
      maxChars: 1000000,
      isVision: (model.capabilities || []).includes("vision"),
    });
  }
}

// 포트 문자열("8049")로 패밀리 조회
function getFamilyByPort(port) {
  return MODEL_FAMILIES.find((f) => f.port === String(port));
}

// 포트 기반 maxChars 반환 (패밀리 없으면 configDefault)
function getMaxCharsByPort(port, configDefault) {
  const f = getFamilyByPort(port);
  return f && f.maxChars ? f.maxChars : configDefault;
}

// 포트 기반 noTools 여부
function isNoToolsByPort(port) {
  const f = getFamilyByPort(port);
  return f?.noTools === true;
}
module.exports = {
  MODEL_FAMILIES,
  getFamilyByPort,
  getMaxCharsByPort,
  isNoToolsByPort,
};
