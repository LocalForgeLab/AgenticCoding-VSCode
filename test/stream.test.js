"use strict";

const assert = require("node:assert/strict");
const http = require("node:http");
const { test } = require("node:test");
const { streamCompletion } = require(
  process.env.AGENTIC_STREAM_PATH || "../src/chat/stream",
);
async function withServer(handler, check) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await check("http://127.0.0.1:" + server.address().port + "/v1");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}
test(
  "HTTP errors preserve the server " + "message, status and endpoint",
  async () => {
    await withServer(
      (request, response) => {
        response.writeHead(500, { "Content-Type": "application/json" });
        response.end(
          JSON.stringify({ error: { message: "Parse Error: JS Exception" } }),
        );
      },
      async (baseUrl) => {
        await assert.rejects(
          streamCompletion(baseUrl, "", {}, 1000, () => {}),
          (error) =>
            error.message ===
            "HTTP 500 (" +
              baseUrl +
              "/chat/completions): Parse Error: JS Exception",
        );
      },
    );
  },
);
test(
  "streamed server errors reject " +
    "instead of producing an empty " +
    "success",
  async () => {
    await withServer(
      (request, response) => {
        response.writeHead(200, { "Content-Type": "text/event-stream" });
        response.end(
          'data: {"error":{"message":"Parse' + ' Error: JS Exception"}}\n\n',
        );
      },
      async (baseUrl) => {
        await assert.rejects(
          streamCompletion(baseUrl, "", {}, 1000, () => {}),
          /Stream error .*Parse Error: JS Exception/,
        );
      },
    );
  },
);
test("normal content and tool calls still stream successfully", async () => {
  await withServer(
    (request, response) => {
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.end(
        'data: {"choices":[{"delta":{"con' +
          'tent":"hello","tool_calls":[{"in' +
          'dex":0,"id":"call_1","function":' +
          '{"name":"read_file","arguments":' +
          '"{}"}}]}}]}\n\ndata: [DONE]\n\n',
      );
    },
    async (baseUrl) => {
      const chunks = [];
      const result = await streamCompletion(baseUrl, "", {}, 1000, (chunk) =>
        chunks.push(chunk),
      );
      assert.deepEqual(chunks, ["hello"]);
      assert.equal(result.aborted, false);
      assert.deepEqual(result.toolCalls, [
        {
          id: "call_1",
          type: "function",
          function: { name: "read_file", arguments: "{}" },
        },
      ]);
    },
  );
});
test(
  "UTF-8 bytes split across chunks " +
    "and a final line without " +
    "newline are preserved",
  async () => {
    const text = "\uC548\uB155\uD558\uC138\uC694";
    await withServer(
      (request, response) => {
        response.writeHead(200, { "Content-Type": "text/event-stream" });
        const data = Buffer.from(
          "data:" + JSON.stringify({ choices: [{ delta: { content: text } }] }),
        );
        const split = data.indexOf(Buffer.from(text)) + 1;
        response.write(data.subarray(0, split));
        setImmediate(() => response.end(data.subarray(split)));
      },
      async (baseUrl) => {
        const chunks = [];
        await streamCompletion(baseUrl, "", {}, 1000, (chunk) =>
          chunks.push(chunk),
        );
        assert.equal(chunks.join(""), text);
      },
    );
  },
);
test("an already aborted request does not connect to the server", async () => {
  const controller = new AbortController();
  controller.abort();
  const result = await streamCompletion(
    "http://127.0.0.1:1/v1",
    "",
    {},
    1000,
    () => {},
    controller.signal,
  );
  assert.deepEqual(result, { toolCalls: [], aborted: true });
});
test("aborting during streaming cancels generation", async () => {
  await withServer(
    (request, response) => {
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.write(
        'data: {"choices":[{"delta":{"con' + 'tent":"hello"}}]}\n\n',
      );
    },
    async (baseUrl) => {
      const controller = new AbortController();
      const result = await streamCompletion(
        baseUrl,
        "",
        {},
        1000,
        () => controller.abort(),
        controller.signal,
      );
      assert.equal(result.aborted, true);
    },
  );
});
test("idle streams time out instead of remaining pending", async () => {
  await withServer(
    (request, response) => {
      response.writeHead(200, { "Content-Type": "text/event-stream" });
      response.flushHeaders();
    },
    async (baseUrl) => {
      await assert.rejects(
        streamCompletion(baseUrl, "", {}, 30, () => {}),
        /timed out/,
      );
    },
  );
});
test(
  "malformed stream data fails " + "visibly instead of being " + "discarded",
  async () => {
    await withServer(
      (request, response) => {
        response.writeHead(200, { "Content-Type": "text/event-stream" });
        response.end("data: invalid-json\n\n");
      },
      async (baseUrl) => {
        await assert.rejects(
          streamCompletion(baseUrl, "", {}, 1000, () => {}),
          /Chat transport/,
        );
      },
    );
  },
);
test("finish reasons and usage survive events without a delta", async () => {
  for (const reason of ["stop", "length", "tool_calls"]) {
    await withServer(
      (request, response) => {
        response.writeHead(200, { "Content-Type": "text/event-stream" });
        response.end(
          "data: " +
            JSON.stringify({ choices: [{ finish_reason: reason }] }) +
            "\n\n" +
            ('data: {"choices":[],"usage":{"co' +
              'mpletion_tokens":17}}\n\ndata: ' +
              "[DONE]\n\n"),
        );
      },
      async (baseUrl) => {
        const result = await streamCompletion(baseUrl, "", {}, 1000, () => {});
        assert.equal(result.finishReason, reason);
        assert.equal(result.usage.completion_tokens, 17);
      },
    );
  }
});
test("repeated prose cancels the stream and discards pending tool calls",
  async () => {
    const paragraphs = [
      "Let me think of possible steps. The user might " +
        "need to create a new project. Let me see. ",
      [
        "Since I can't ask them directly, perhaps I should think of common",
        "issues people face when working with code. Let me think of possible",
        "scenarios where someone might need help with their code. For example,",
        "maybe they need to create a new project but can't because they don't",
        "have a project name. Or maybe they need help with a task that",
        "involves",
        "code, like using a tool, or maybe they need to create a new project,",
        "or set up a form, or handle a website's errors. Let me think of",
        "possible scenarios where someone might need assistance.",
      ].join(" ") + " ",
    ];
    for (const sentence of paragraphs) {
      await withServer((request, response) => {
        response.writeHead(200, { "Content-Type": "text/event-stream" });
        for (let index = 0; index < 20; index++) {
          for (const content of sentence.match(/[\s\S]{1,37}/g)) {
            response.write("data: " + JSON.stringify({ choices: [{ delta: {
              content,
              tool_calls: [{ index: 0, id: "call", function: {
                name: "write_file", arguments: "{",
              } }],
            } }] }) + "\n\n");
          }
        }
      }, async (baseUrl) => {
        const chunks = [];
        const result = await streamCompletion(baseUrl, "", {}, 1000,
          (chunk) => chunks.push(chunk));
        assert.equal(result.finishReason, "repetition");
        assert.deepEqual(result.toolCalls, []);
        const limit = sentence.length > 512 ? 4 : 9;
        assert.ok(chunks.join("").length <= sentence.length * limit);
      });
    }
  });
test("intentional repeated code inside a fence is not cancelled", async () => {
  const text = "```text\n" +
    "sample repeated line for a data fixture\n".repeat(40) +
    "```\nFinished the fixture.";
  await withServer((request, response) => {
    response.writeHead(200, { "Content-Type": "text/event-stream" });
    for (const content of text.match(/.{1,7}|\n/g)) {
      response.write("data: " + JSON.stringify({
        choices: [{ delta: { content } }],
      }) + "\n\n");
    }
    response.end('data: {"choices":[{"finish_reason":"stop"}]}\n\n');
  }, async (baseUrl) => {
    const chunks = [];
    const result = await streamCompletion(baseUrl, "", {}, 1000,
      (chunk) => chunks.push(chunk));
    assert.equal(result.finishReason, "stop");
    assert.equal(chunks.join(""), text);
  });
});
test("repetition stop never continues or executes partial tool calls",
  async () => {
    const { createProvider } = require("./helpers/provider");
    const fixture = createProvider(["active-qwen.gguf"], undefined, [{
      text: "Repeated text", finishReason: "repetition", toolCalls: [{
        id: "incomplete", type: "function",
        function: { name: "write_file", arguments: "{" },
      }],
    }]);
    fixture.provider._currentMode = "agent";
    await fixture.provider._sendChat("Write project files for this task");
    assert.equal(fixture.requests.length, 1);
    assert.equal(fixture.executions.length, 0);
    assert.equal(fixture.provider._streaming, false);
    assert.match(fixture.provider._history.at(-1).content,
      /repetitive output detected/);
  });
