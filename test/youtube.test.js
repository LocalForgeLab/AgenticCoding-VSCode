"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  extractVideoId,
  fetchTranscript,
} = require("../src/tools/web/youtube");
const { createProvider } = require("./helpers/provider");

test("extractVideoId parses standard, short, shorts, and embed URLs", () => {
  const id = "9RuODM44Kpc";
  assert.equal(
    extractVideoId("https://www.youtube.com/watch?v=" + id),
    id,
  );
  assert.equal(
    extractVideoId("https://youtu.be/" + id + "?t=10"),
    id,
  );
  assert.equal(
    extractVideoId("https://www.youtube.com/shorts/" + id),
    id,
  );
  assert.equal(
    extractVideoId("https://www.youtube.com/embed/" + id),
    id,
  );
  assert.equal(
    extractVideoId("https://www.youtube.com/watch?v=" + id + " /요약 해줘"),
    id,
  );
  assert.equal(
    extractVideoId("요약해줘 https://www.youtube.com/watch?v=" + id),
    id,
  );
  assert.equal(extractVideoId("https://example.com/watch?v=" + id), null);
  assert.equal(extractVideoId("not a url"), null);
});

test("fetchTranscript fails safely on invalid video IDs", () => {
  assert.equal(fetchTranscript(""), null);
  assert.equal(fetchTranscript(null), null);
  assert.equal(fetchTranscript("non_existent_id_xyz123"), null);
});

test(
  "chat requests send repeat_penalty and model-appropriate temperature",
  async () => {
    const { provider, requests } = createProvider(["EXAONE-Deep-7.8B"]);
    provider._currentModel = "EXAONE-Deep-7.8B";
    delete provider._buildSystemMessages;
    await provider._sendChat("Explain this project");
    assert.equal(requests.length, 1);
    const body = requests[0].body;
    assert.equal(body.repeat_penalty, 1.15);
    assert.equal(body.temperature, 0.6);
  });

test("transcript attachment is included when summarizing video", async () => {
  const { provider, requests } = createProvider(["EXAONE-Deep-7.8B"]);
  delete provider._buildSystemMessages;
  const yt = require("../src/tools/web/youtube");
  const orig = yt.fetchTranscript;
  yt.fetchTranscript = () => "Mocked video dialogue transcript";
  try {
    await provider._sendChat(
      "https://www.youtube.com/watch?v=mock1234567 요약해줘",
    );
    assert.equal(requests.length, 1);
    const sent = requests[0].body.messages;
    assert.match(
      sent.at(-1).content,
      /YouTube 영상 자막[\s\S]*Mocked video dialogue transcript/,
    );
  } finally {
    yt.fetchTranscript = orig;
  }
});

test("reasoning models omit system messages per usage guidelines", async () => {
  const { provider, requests } = createProvider(["EXAONE-Deep-7.8B"]);
  provider._currentModel = "EXAONE-Deep-7.8B";
  await provider._sendChat("테스트 질문");
  assert.equal(requests.length, 1);
  const sent = requests[0].body.messages;
  assert.equal(sent.some((m) => m.role === "system"), false);
});
