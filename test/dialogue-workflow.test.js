"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  isDesignOrImageDialogue,
  getDialogueWorkflowPrompt,
} = require("../src/chat/dialogue-workflow");
const { createProvider } = require("./helpers/provider");

test("isDesignOrImageDialogue detects visual review & design queries", () => {
  assert.equal(
    isDesignOrImageDialogue("사진보고 대화 필요", true),
    true,
  );
  assert.equal(
    isDesignOrImageDialogue("이 UI 사진 어때? 어떻게 변경하면 좋을까?", false),
    true,
  );
  assert.equal(
    isDesignOrImageDialogue("구조 설계 검토 부탁해", false),
    true,
  );
  assert.equal(
    isDesignOrImageDialogue("진행", false),
    false,
  );
  assert.equal(
    isDesignOrImageDialogue("이 설계대로 진행해줘", false),
    false,
  );
  assert.equal(
    isDesignOrImageDialogue("view_widgets.py 파일 수정해줘", true),
    false,
  );
  assert.equal(
    isDesignOrImageDialogue("Please fix this bug in view.py", true),
    false,
  );
});

test("image review stage injects workflow prompt and omits full file body",
  async () => {
    const { provider } = createProvider([], undefined, [], {
      includeWorkspaceSnapshot: true,
    });
    delete provider._buildSystemMessages;

    const normal = await provider._buildSystemMessages("일반 질문", 128000, false);
    assert.equal(
      normal[0].content.includes("WORKFLOW STAGE: IMAGE REVIEW"),
      false,
    );

    const review = await provider._buildSystemMessages(
      "사진보고 대화 필요",
      128000,
      true,
    );
    assert.equal(
      review[0].content.includes("WORKFLOW STAGE: IMAGE REVIEW"),
      true,
    );
    assert.match(
      review[0].content,
      /Do not modify files, invoke editing tools/,
    );
  });

test("agent mode keeps tools enabled when images are attached",
  async () => {
    const { provider } = createProvider(["qwen2-vl-7b.gguf"]);
    provider._currentMode = "agent";
    provider.mcpManager.getTools = () => [
      {
        type: "function",
        function: { name: "write_file", description: "Write file" },
      },
    ];

    let capturedTools = null;
    provider._runChatRounds = async (params) => {
      capturedTools = params.tools;
      return "사진을 확인하고 수정하겠습니다.";
    };

    await provider._sendChat(
      "[Attached Image: C:\\test.png] (Vision processing required)사진 비정상",
    );

    assert.ok(capturedTools);
    assert.equal(capturedTools.length, 1);
  });
