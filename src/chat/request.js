"use strict";

const { getMaxCharsByPort } = require("./model-families");
const path = require("path");
const fs = require("fs");
const { streamCompletion } = require("./stream");
const { getRuntimeContext } = require("./runtime-context");
const {
  MODEL_REGISTRY,
  getMaxChars,
  isMuseGlimmerModelId,
  isOfficialQwen35ModelId,
  isVisionModel,
  resolvePort,
} = require("./model-registry");
const { isDesignOrImageDialogue } = require("./dialogue-workflow");
const {
  stripOldImages,
  readImageAsDataUrl,
} = require("./image-handler");
const { saveInterruptedRecord, appendWorkLog } = require("./auto-record");
// true → 포트 패밀리 기반 단순 목록 / false → 기존 bat 파일명 목록으로 즉시 복귀
const USE_MODEL_FAMILIES = true;
const actions = {
  _getRuntimeContext(baseUrl, apiKey) {
    return getRuntimeContext(baseUrl, apiKey, this._abortController.signal);
  },
  /*
  ── Core chat
  ──────────────────────────────────────────────────────────
  */

  async _sendChat(userText) {
    const intakeText = userText.trim().replace(/[.!?~\s]+$/g, "");
    const greeting =
      /^(안녕(?:하세요|하십니까)?|반가워(?:요)?|hi|hello|hey|시작|start)$/i;
    const taskQuestion =
      "어떤 작업을 할까요? 대상 프로젝트와 원하는 작업을 알려주세요.";
    const urlQuestion = "이 링크로 어떤 작업을 할까요? " +
      "요약, 내용 확인, 코드 관련 분석 중 원하는 작업을 알려주세요.";
    const lastMessage = this._history.at(-1);
    const awaitingTask = !this._history.length ||
      (lastMessage?.role === "assistant" &&
        [taskQuestion, urlQuestion].includes(lastMessage.content));
    let bareUrl = false;
    if (awaitingTask && /^https?:\/\/\S+$/i.test(userText.trim())) {
      try {
        bareUrl = Boolean(new URL(userText.trim()).hostname);
      } catch {}
    }
    if (greeting.test(intakeText) || bareUrl) {
      const reply = bareUrl ? urlQuestion : taskQuestion;
      this._history.push({ role: "user", content: userText });
      this._history.push({ role: "assistant", content: reply });
      this._lastAssistantText = reply;
      this._context.workspaceState.update("chatHistory", this._history);
      this._postMsg({ type: "startMessage" });
      this._postMsg({ type: "appendChunk", text: reply });
      this._postMsg({ type: "endMessage" });
      this._logOp("chat_intake", {
        reason: bareUrl ? "missing_url_task" : "no_task_requested",
      });
      return;
    }
    this._streaming = true;
    this._abortController = new AbortController();
    this._postMsg({ type: "startMessage" });
    let baseUrl = (this._cfg("baseUrl") || "http://127.0.0.1:8038/v1").replace(
      /\/$/,
      "",
    );
    const model = this._currentModel || this._cfg("model") || "gemma-4-26b";
    baseUrl = resolvePort(model, baseUrl, this._serverPortOverride);
    let modelToSend = model;
    if (modelToSend.startsWith("start_")) {
      modelToSend = modelToSend
        .replace(/^start_/, "")
        .replace(/_gguf_gpu$/, "")
        .replace(/_gguf$/, "")
        .replace(/_/g, "-");
      if (modelToSend.includes("qwen25-coder"))
        modelToSend = modelToSend.replace("qwen25", "qwen2.5");
      if (modelToSend.includes("gemma4"))
        modelToSend = modelToSend.replace("gemma4", "gemma-4");
    }
    const apiKey = this._cfg("apiKey") || "";
    const isDeepModel = /deep|reason|r1/i.test(modelToSend);
    const configuredTemp = this._cfg("temperature");
    const temperature = Number.isFinite(configuredTemp)
      ? configuredTemp
      : (isDeepModel ? 0.6 : 0.2);
    const configuredPenalty = this._cfg("repeatPenalty");
    const repeatPenalty = Number.isFinite(configuredPenalty)
      ? configuredPenalty
      : 1.15;
    const maxTokens = this._cfg("maxTokens") ?? 16384;
    const continuationLimit = this._cfg("maxAutoContinuations");
    const maxAutoContinuations = Number.isInteger(continuationLimit)
      ? Math.max(0, Math.min(20, continuationLimit))
      : 3;
    const roundLimit = this._cfg("maxTaskRounds");
    const maxTaskRounds = Number.isInteger(roundLimit)
      ? Math.max(5, Math.min(100, roundLimit))
      : 30;
    const timeoutMs = this._cfg("requestTimeoutMs") ?? 300000;
    const configDefault = this._cfg("maxContextChars") ?? 128000;
    const maxContextChars = USE_MODEL_FAMILIES
      ? getMaxCharsByPort(this._serverPortOverride, configDefault)
      : getMaxChars(model, configDefault);
    try {
      const serverModels = await this._fetchServerModels(baseUrl, apiKey);
      if (this._abortController.signal.aborted) return;
      if (!serverModels.length)
        throw new Error("No active model found at " + baseUrl + "/models");
      if (!serverModels.includes(modelToSend)) {
        if (serverModels.length !== 1)
          throw new Error("Select an active model from " + baseUrl + "/models");
        modelToSend = serverModels[0];
      }
      this._publishModels(serverModels, modelToSend, baseUrl);
      const runtimeContext = await this._getRuntimeContext(baseUrl, apiKey);
      if (this._abortController.signal.aborted) return;
      if (this._cfg("enableAutoModeDetection") === true) {
        const detected = await this.helperAgent.classifyIntent(userText);
        if (detected && detected !== this._currentMode) {
          this._currentMode = detected;
          this._postMsg({ type: "updateMode", mode: detected });
        }
      }
      const imageRegex = /\[Attached Image: ([^\]]+)\]/g;
      const images = [];
      let matchImg;
      while ((matchImg = imageRegex.exec(userText)) !== null) {
        const imgPath = matchImg[1];
        if (fs.existsSync(imgPath)) {
          try {
            const url = readImageAsDataUrl(imgPath);
            images.push({
              type: "image_url",
              image_url: { url },
            });
          } catch (e) {
            console.error("[AgenticCoding] Image read error:", e);
          }
        }
      }
      const rawText = userText
        .replace(imageRegex, "")
        .replace(/\(Vision processing required\)/g, "")
        .trim();
      const visionSupported =
        runtimeContext?.vision !== undefined
          ? runtimeContext.vision
          : isVisionModel(modelToSend) || isVisionModel(model);
      if (images.length > 0 && !visionSupported) {
        this._postMsg({
          type: "appendChunk",
          text:
            "⚠️ 현재 모델(" +
            modelToSend +
            ")은 비전(mmproj)을 지원하지 않아 텍스트만 전송합니다.\n\n",
        });
        images.length = 0;
      }
      const isImageDialogue =
        this._currentMode !== "agent" &&
        isDesignOrImageDialogue(rawText, images.length > 0);
      const systemMsgs = isDeepModel
        ? []
        : await this._buildSystemMessages(
            rawText || userText,
            maxContextChars,
            isImageDialogue,
          );
      let userMsgContent;
      if (images.length > 0) {
        userMsgContent = [
          { type: "text", text: rawText || "첨부된 이미지를 분석해줘." },
          ...images,
        ];
      } else {
        userMsgContent = rawText || userText;
      }
      const youtube = require("../tools/web/youtube");
      const currentVid = youtube.extractVideoId(userText);
      const prevUser = this._history
        .findLast((m) => m.role === "user");
      const prevText = typeof prevUser?.content === "string"
        ? prevUser.content
        : "";
      const prevVid = youtube.extractVideoId(prevText);
      const targetVid = currentVid || (
        /요약|내용|자막|summary|transcript/i.test(userText) ? prevVid : null
      );
      if (targetVid) {
        const transcript = youtube.fetchTranscript(targetVid);
        if (transcript) {
          const banner =
            "[YouTube 영상 자막: https://www.youtube.com/watch?v=" +
            targetVid +
            "]\n" +
            transcript.slice(0, 16000) +
            (transcript.length > 16000 ? "\n[자막 일부 생략]" : "") +
            "\n\n위 영상 자막의 핵심 내용을 한국어로 명확하게 요약해줘.";
          if (typeof userMsgContent === "string") {
            userMsgContent = banner;
          } else if (Array.isArray(userMsgContent)) {
            const first = userMsgContent.find((p) => p.type === "text");
            if (first) first.text = banner;
          }
        }
      }
      const userTurn = { role: "user", content: userMsgContent };
      const reqHistory = stripOldImages(
        [...this._getRequestHistory(), userTurn],
        userTurn,
      );
      const trimmed = this._trimHistory(reqHistory, maxContextChars);
      const allMessages = [...systemMsgs, ...trimmed];
      this._history.push(userTurn);
      this._context.workspaceState.update(
        "chatHistory",
        stripOldImages(this._history, null),
      );
      const noTools =
        MODEL_REGISTRY.find((m) => modelToSend.toLowerCase().includes(m.key))
          ?.noTools === true;
      const tools =
        this._currentMode === "agent" && !noTools && !isImageDialogue
          ? this.mcpManager.getTools()
          : [];
      const isMuseGlimmer = isMuseGlimmerModelId(modelToSend);
      const effectiveTemp = Number.isFinite(configuredTemp)
        ? configuredTemp
        : (isMuseGlimmer ? 1.0 : temperature);
      const chatTemplateKwargs = isOfficialQwen35ModelId(modelToSend)
        ? { enable_thinking: false }
        : isMuseGlimmer
          ? { reasoning_effort: "medium" }
          : undefined;
      const assistantText = await this._runChatRounds({
        baseUrl,
        apiKey,
        allMessages,
        tools,
        modelToSend,
        temperature: effectiveTemp,
        repeatPenalty,
        chatTemplateKwargs,
        maxTokens,
        maxAutoContinuations,
        maxTaskRounds,
        timeoutMs,
        maxContextChars,
        runtimeContext,
      });
      this._lastAssistantText = assistantText;
      this._history.push({ role: "assistant", content: assistantText });
      this._context.workspaceState.update(
        "chatHistory",
        stripOldImages(this._history, null),
      );
      this._logOp("chat", {
        userLen: userText.length,
        responseLen: assistantText.length,
      });
      appendWorkLog({
        heading: `Chat (${this._currentMode})`,
        body: "요청: " + userText + "\n\n응답:\n" + assistantText,
      });
    } catch (e) {
      const saved = saveInterruptedRecord({
        userText, errorMessage: e.message, mode: this._currentMode,
      });
      this._logOp("chat_error", { baseUrl, error: e.message, saved });
      this._postMsg({
        type: "error",
        text:
          "Chat request (" +
          baseUrl +
          "): " +
          e.message +
          (saved ? "\n[작업기록 자동 저장됨: " + path.basename(saved) + "]" : ""),
      });
    } finally {
      this._streaming = false;
      this._abortController = null;
      this._postMsg({ type: "endMessage" });
    }
  },
};
module.exports = actions;
