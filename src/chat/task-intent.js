"use strict";

function taskText(message) {
  if (typeof message?.content === "string") return message.content;
  if (!Array.isArray(message?.content)) return "";
  return message.content.filter((part) => part.type === "text")
    .map((part) => part.text).join("\n");
}

function executionKind(input, mode) {
  if (mode !== "agent") return null;
  const text = input.trim().replace(/^[*#>\s-]+/, "");
  if (/구현\s*전|설명만|방법만|예시|예를\s*들|가령|예\s*[):]/.test(text) ||
    /어떻게|하는\s*(?:법|방법)|리뷰란/.test(text) ||
    /\b(?:explain|how to|for example)\b/i.test(text)) return null;
  const readOnly = /(?:수정|변경|편집|코딩)\s*하지\s*(?:마|말)/.test(text) ||
    /\b(?:do not|don't)\s+(?:edit|modify|change|write|delete)\b/i.test(text);
  if (/(?:탐색|리뷰|조사|테스트|실행)\s*하지\s*(?:마|말)/.test(text))
    return null;
  const actionable = text.replace(
    /\b(?:do not|don't)\s+(?:edit|modify|change|write|delete)\b[^,.]*/gi, "",
  );
  if (/\b(?:do not|don't)\b/i.test(actionable)) return null;
  const englishAction = new RegExp("^\\s*(?:please\\s+)?" +
    "(?:fix|edit|implement|create|modify|patch|test|check|review|inspect|" +
    "explore)\\b", "i").test(text);
  const action =
    /해\s*줘|해주세요|하라|하세요|부탁|실제로|직접|후\s*보고/.test(text) ||
    englishAction;
  const bare = text.length < 80 &&
    !/[?？]|무엇|왜|인가|일까|설명/.test(text);
  if (!action && !bare) return null;
  if (/^(?:기능|코드|파일)?\s*(?:수정|변경|추가|구현)(?:해\s*줘|해주세요)?[.!]*$/
    .test(text)) return null;
  if (!readOnly && (/수정|고쳐|구현|추가|삭제|패치|만들어|작성/.test(text) ||
    /^\s*(?:please\s+)?(?:fix|edit|implement|create|modify|patch)\b/i
      .test(text))) return "edit";
  if (/기능\s*(?:점검|확인)|동작\s*(?:점검|확인)|테스트/.test(text) ||
    /^\s*(?:please\s+)?(?:test|check)\b/i.test(text)) return "check";
  if (/동작\s*(?:안\s*(?:함|해|돼|됨)|하지\s*않)|작동\s*안|오류|에러/.test(text) ||
    /^여전히\s*안\s*(?:돼|됨|함)/.test(text) ||
    /\b(?:not working|broken|error)\b/i.test(text)) return "diagnose";
  if (/구조\s*(?:탐색|파악|확인|분석)|코드\s*리뷰|프로젝트\s*(?:탐색|분석|리뷰)|폴더\s*탐색/
    .test(text) ||
    /^\s*(?:please\s+)?(?:review|inspect|explore)\b/i.test(text))
    return /리뷰|review/i.test(text) ? "review" : "inspect";
  return null;
}

function isFollowUp(text) {
  return /^(?:계속|이어서|다시\s*(?:해\s*줘|시도해\s*줘)|여전히\s*안\s*(?:돼|됨|함))[.!?\s]*$/
    .test(text.trim()) ||
    /^(?:아까|그\s*(?:버튼|기능|파일|오류|부분)|그거|같은\s*문제|여전히)/
      .test(text.trim());
}

function isContinuation(text) {
  return /^(?:계속|이어서|다시\s*(?:해\s*줘|시도해\s*줘))[.!?\s]*$/
    .test(text.trim());
}

function resolveExecutionTask(messages, mode) {
  if (mode !== "agent") return null;
  const users = messages.filter((message) => message.role === "user");
  const latest = taskText(users.at(-1)).trim();
  const kind = executionKind(latest, mode);
  if (!kind && !isContinuation(latest)) return null;
  let origin = "";
  let previousKind = null;
  if (isFollowUp(latest)) {
    for (const message of users.slice(-7, -1).reverse()) {
      const text = taskText(message).trim();
      const found = executionKind(text, mode);
      if (found) {
        previousKind ||= found;
        origin = text;
      }
      if (isContinuation(text) || (found && isFollowUp(text))) continue;
      break;
    }
  }
  // Inheritance supplies a target, never new permission to edit.
  const inherited = !kind && previousKind;
  const resolved = kind || inherited;
  if (!resolved) return null;
  return { kind: resolved, origin, latest };
}

module.exports = { taskText, executionKind, resolveExecutionTask };
