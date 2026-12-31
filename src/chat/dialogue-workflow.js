"use strict";

const EXPLICIT_CODE_ACTION =
  /(?:진행|수정|작성|만들어|구현|추가|반영|고쳐|적용|실행|패치|삭제)(?:해줘|하세요|요|해라|할래|하길|바람|줘)?/i;
const EXPLICIT_CODE_ACTION_EN = new RegExp(
  "\\b(?:proceed|continue|modify|fix|implement|create|edit|" +
    "write|patch|update|delete|run|apply)\\b",
  "i",
);
const DIALOGUE_OR_DESIGN =
  /(?:사진|이미지|스크린샷|캡처|그림|설계|구조|아키텍처|대화|의견|어때|검토|분석|상의|조언|방향|어떻게)/i;

function isDesignOrImageDialogue(userText, hasImages = false) {
  if (!userText && !hasImages) return false;
  const text = (userText || "").trim();
  if (EXPLICIT_CODE_ACTION.test(text) || EXPLICIT_CODE_ACTION_EN.test(text)) {
    return false;
  }
  return DIALOGUE_OR_DESIGN.test(text);
}

function getDialogueWorkflowPrompt() {
  return (
    "WORKFLOW STAGE: IMAGE REVIEW & DESIGN CONSULTATION\n" +
    "The user is sharing visual context or discussing design.\n" +
    "Follow this structured workflow:\n" +
    "1. Thoroughly discuss and analyze the visual context or user question.\n" +
    "2. Propose a clear design plan or architectural structure.\n" +
    "3. Do not modify files, invoke editing tools, or output " +
    "code diffs yet.\n" +
    "4. Ask the user for confirmation or feedback before coding begins."
  );
}

module.exports = {
  isDesignOrImageDialogue,
  getDialogueWorkflowPrompt,
};
