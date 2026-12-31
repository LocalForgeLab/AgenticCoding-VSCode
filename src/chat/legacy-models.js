module.exports = [
  {
    key: "start_hermes3_llama31_8b_q8_gguf_gpu",
    port: "8036",
    maxChars: 32000,
  },
  {
    key: "start_hermes3_llama31_8b_q6_gguf_gpu",
    port: "8036",
    maxChars: 32000,
  },
  {
    key: "start_hermes3_llama31_8b_q5_gguf_gpu",
    port: "8036",
    maxChars: 32000,
  },
  { key: "hermes", port: "8036", maxChars: 32000 },
  { key: "qwen25_coder", port: "8037", maxChars: 1000000 },
  { key: "qwen2.5-coder", port: "8037", maxChars: 1000000 },
  { key: "coder_14b", port: "8037", maxChars: 1000000 },
  { key: "coder-14b", port: "8037", maxChars: 1000000 },
  { key: "qwen2-vl-7b", port: "8038", maxChars: 1000000, isVision: true },
  { key: "vl_7b", port: "8038", maxChars: 1000000, isVision: true },
  { key: "qwen3vl_8b", port: "8039", maxChars: 1000000, isVision: true },
  { key: "qwen35vl", port: "8044", maxChars: 1000000, isVision: true },
  { key: "qwen35_9b_ud", port: "8044", maxChars: 1000000 },
  { key: "internvl", port: "8035", maxChars: 8000, isVision: true },
  { key: "gemma-4-12b", port: "8034", maxChars: 1000000, isVision: true },
  { key: "gemma4-12b", port: "8034", maxChars: 1000000, isVision: true },
  { key: "12b", port: "8034", maxChars: 1000000, isVision: true },
  { key: "e4b-q4", port: "8033", maxChars: 8000, isVision: true },
  { key: "e4b-unc", port: "8055", maxChars: 32768, isVision: true },
  { key: "e2b-f16", port: "8032", maxChars: 8000 },
  { key: "e2b", port: "8001", maxChars: 8000 },
  { key: "e4b", port: "8033", maxChars: 8000, isVision: true },
  { key: "gemma-4-31b-q8kxl", port: "8045", maxChars: 1000000 },
  { key: "gemma-4-31b-q6kxl", port: "8045", maxChars: 1000000 },
  { key: "gemma-4-31b-q5kxl", port: "8045", maxChars: 1000000 },
  { key: "gemma-4-31b", port: "8045", maxChars: 1000000 },
  { key: "gemma-4-26b-q8kxl", port: "8038", maxChars: 1000000 },
  { key: "gemma-4-26b-q6kxl", port: "8038", maxChars: 1000000 },
  { key: "gemma-4-26b-q5kxl", port: "8038", maxChars: 1000000 },
  { key: "gemma-4-26b", port: "8038", maxChars: 1000000 },
  {
    key: "qwen3.6-35b-a3b-ud-q8kxl",
    port: "8041",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "qwen3.6-35b-a3b-ud-q6kxl",
    port: "8041",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "qwen3.6-35b-a3b-ud-q5kxl",
    port: "8041",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "qwen3.6-35b-a3b-ud-q5km",
    port: "8041",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "qwen3.6-35b-a3b-ud-q4",
    port: "8041",
    maxChars: 1000000,
    isVision: true,
  },
  { key: "qwen3635b", port: "8041", maxChars: 1000000, isVision: true },
  { key: "qwen3.6-35b", port: "8041", maxChars: 1000000, isVision: true },
  {
    key: "qwen3.8-27b-ud-q8kxl",
    port: "8060",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "qwen3.8-27b-ud-q6kxl",
    port: "8060",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "qwen3.8-27b-ud-q5kxl",
    port: "8060",
    maxChars: 1000000,
    isVision: true,
  },
  { key: "qwen3.8-27b-ud", port: "8060", maxChars: 1000000, isVision: true },
  { key: "madlad-10b-q8", port: "8015", maxChars: 1500 },
  { key: "madlad-10b-q6", port: "8015", maxChars: 1500 },
  { key: "madlad-10b", port: "8015", maxChars: 1500 },
  { key: "madlad", port: "8015", maxChars: 1500 },
  { key: "bonsai-8b", port: "8051", maxChars: 8000 },
  { key: "ternary-bonsai", port: "8051", maxChars: 8000 },
  { key: "bonsai", port: "8051", maxChars: 8000 },
  { key: "bllossom-3b", port: "8052", maxChars: 8000, noTools: true },
  { key: "bllossom", port: "8052", maxChars: 8000, noTools: true },
  { key: "exaone-7.8b", port: "8053", maxChars: 32000 },
  { key: "exaone35", port: "8053", maxChars: 32000 },
  { key: "exaone45", port: "8054", maxChars: 262144, isVision: true },
  { key: "exaone-4.5", port: "8054", maxChars: 262144, isVision: true },
  { key: "exaone-deep-32b", port: "8058", maxChars: 32768 },
  { key: "exaone-deep-7", port: "8059", maxChars: 32768 },
  { key: "exaone-deep", port: "8058", maxChars: 32768 },
  { key: "eeve-10.8b", port: "8058", maxChars: 32768 },
  { key: "eeve", port: "8058", maxChars: 32768 },
  { key: "bllossom-vision-8b", port: "8058", maxChars: 32768, isVision: true },
  { key: "exaone", port: "8053", maxChars: 32000 } /*
  ── Port 8047 — Qwen3.5-9B Uncensored (텍스트 전용, 비전 미지원)
  ──────────
  */,
  { key: "qwen3.5-9b-uncensored", port: "8047", maxChars: 1000000 },
  { key: "qwen35vl_9b_uncensored_q8", port: "8047", maxChars: 1000000 },
  { key: "qwen35vl_9b_uncensored_q6", port: "8047", maxChars: 1000000 },
  { key: "qwen35vl_9b_uncensored_q4", port: "8047", maxChars: 1000000 },
  { key: "qwen35vl_9b_uncensored", port: "8047", maxChars: 1000000 },
  { key: "qwen35_9b_uncensored", port: "8047", maxChars: 1000000 } /*
  ── Port 8048 — Qwen3VL-8B Uncensored (비전 가능)
  ────────────────────────
  */,
  {
    key: "qwen3vl-8b-uncensored",
    port: "8048",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "qwen3vl_8b_uncensored",
    port: "8048",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── Port 8049 — Gemma4-26B Uncensored Balanced (비전 가능, 번역
  주용도) ──
  */,
  {
    key: "gemma4-26b-uncensored",
    port: "8049",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "gemma4_26b_uncensored",
    port: "8049",
    maxChars: 1000000,
    isVision: true,
  } /*
  ── Port 8056 — Qwen3.5-35B Uncensored (텍스트 전용)
  ──────────────────────
  */,
  { key: "qwen35-35b-unc", port: "8056", maxChars: 1000000 },
  { key: "qwen3.5-35b-unc", port: "8056", maxChars: 1000000 } /*
  ── Port 8057 — Qwen3.6-27B Uncensored (비전 가능)
  ───────────────────────
  */,
  { key: "qwen3.6-27b-unc", port: "8057", maxChars: 1000000, isVision: true },
  { key: "qwen3627b", port: "8057", maxChars: 1000000, isVision: true } /*
  ── Port 8046 — Qwen3-VL-32B UD (비전 가능)
  ──────────────────────────────
  */,
  { key: "qwen3vl-32b", port: "8046", maxChars: 1000000, isVision: true },
  { key: "qwen3vl32b", port: "8046", maxChars: 1000000, isVision: true } /*
  ── Port 8042 — Qwen3.6-VL-REAP-26B (비전, 좌표추출 특화)
  ───────────────
  */,
  { key: "qwen3.6-vl-26b", port: "8042", maxChars: 1000000, isVision: true },
  { key: "reap-26b", port: "8042", maxChars: 1000000, isVision: true } /*
  ── Port 8043 — Qwen2.5-VL-72B (비전 가능)
  ───────────────────────────────
  */,
  { key: "qwen2.5-vl-72b", port: "8043", maxChars: 1000000, isVision: true },
  { key: "qwen25vl72", port: "8043", maxChars: 1000000, isVision: true } /*
  ── Port 8005 — FunctionGemma-270M (보조 헬퍼)
  ─────────────────────────────
  */,
  { key: "functiongemma-270m", port: "8005", maxChars: 4096 },
  { key: "helper_270m", port: "8005", maxChars: 4096 } /*
  ── Port 8062 — Qwopus3.6-27B-Coder-MTP (비전 가능, 에이전트 코딩)
  ──────────
  */,
  {
    key: "qwopus3.6-27b-coder",
    port: "8062",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "qwopus36_27b_coder",
    port: "8062",
    maxChars: 1000000,
    isVision: true,
  },
  { key: "qwopus-coder", port: "8062", maxChars: 1000000, isVision: true } /*
  ── User requested custom mappings
  ──────────────────────────────────────────
  */,
  { key: "exaone45_33b", port: "8054", maxChars: 262144, isVision: true },
  { key: "exaone35_7b", port: "8053", maxChars: 32000 },
  { key: "xaone_deep_32b", port: "8058", maxChars: 32768 },
  { key: "exaone_deep_32b", port: "8058", maxChars: 32768 },
  { key: "exaone_deep_7b", port: "8059", maxChars: 32768 },
  {
    key: "gemma4_26b_standard_vision",
    port: "8038",
    maxChars: 1000000,
    isVision: true,
  },
  { key: "gemma4_31b_dh_unc", port: "8045", maxChars: 1000000, isVision: true },
  {
    key: "gemma-4-12b-it_qat",
    port: "8034",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "gemma-4-12b-it-qat",
    port: "8034",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "gemma-4-31b-it_qat",
    port: "8045",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "gemma-4-31b-it-qat",
    port: "8045",
    maxChars: 1000000,
    isVision: true,
  },
  { key: "hermes3_llama31_8b", port: "8036", maxChars: 32000 },
  { key: "madlad_10b", port: "8015", maxChars: 1500 },
  { key: "nllb", port: "8020", maxChars: 4000 },
  { key: "qwen2_vl_7b", port: "8038", maxChars: 1000000, isVision: true },
  {
    key: "qwen3627b_uncensored",
    port: "8057",
    maxChars: 1000000,
    isVision: true,
  },
  {
    key: "qwopus36_27b_coder_mtp",
    port: "8062",
    maxChars: 1000000,
    isVision: true,
  },
  { key: "internvl3_8b_ud", port: "8035", maxChars: 8000, isVision: true },
  { key: "diffusiongemma_26b", port: "8063", maxChars: 4096 },
];
