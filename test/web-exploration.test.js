"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createProvider } = require("./helpers/provider");
const { loadTools } = require("./helpers/tools");
const zlib = require("node:zlib");
function call(name, args, id) {
  return {
    id,
    type: "function",
    function: { name, arguments: JSON.stringify(args) },
  };
}
function webProvider(
  calls,
  final = { text: "Done.", finishReason: "stop" },
  tail = [],
) {
  const fixture = createProvider(["active-qwen.gguf"], undefined, [
    ...calls.map((toolCalls) => ({ toolCalls, finishReason: "tool_calls" })),
    final,
    ...tail,
  ]);
  fixture.provider._currentMode = "agent";
  fixture.provider.mcpManager.getTools = () =>
    ["web_search", "web_fetch", "list_dir"].map((name) => ({
      type: "function",
      function: { name, parameters: { type: "object" } },
    }));
  return fixture;
}
test("web repeats permit one retry then use available evidence", async () => {
  const fixture = webProvider(
    Array.from({ length: 4 }, (_, index) => [
      call("web_fetch", { url: "https://example.test/page" }, "f" + index),
    ]),
  );
  await fixture.provider._sendChat("Find API documentation online");
  assert.equal(fixture.executions.length, 2);
  assert.equal(fixture.requests.length, 5);
  assert.equal(
    fixture.logs.filter((log) => log.type === "web_repeat_blocked").length,
    2,
  );
  assert.deepEqual(
    fixture.requests.at(-1).body.tools.map((tool) => tool.function.name),
    ["list_dir"],
  );
  assert.equal(fixture.provider._history.at(-1).content, "Done.");
});
test("ignoring the web stop instruction cannot loop forever", async () => {
  const fixture = webProvider(
    Array.from({ length: 8 }, (_, index) => [
      call("web_search", { query: "API docs" }, "s" + index),
    ]),
  );
  await fixture.provider._sendChat("Find API documentation online");
  assert.equal(fixture.executions.length, 2);
  assert.equal(fixture.requests.length, 5);
  assert.match(fixture.provider._history.at(-1).content, /exploration stopped/);
  assert.equal(fixture.provider._streaming, false);
});
test("different queries and larger fetch ranges remain available", async () => {
  const fixture = webProvider([
    [call("web_search", { query: "API docs" }, "s1")],
    [call("web_search", { query: "API example" }, "s2")],
    [call("web_fetch", { url: "https://example.test", max_chars: 10 }, "f1")],
    [call("web_fetch", { max_chars: 100, url: "https://example.test" }, "f2")],
    [call("list_dir", { path: "." }, "l1")],
  ]);
  await fixture.provider._sendChat("Find API documentation online");
  assert.equal(fixture.executions.length, 5);
  assert.equal(
    fixture.logs.some((log) => log.type === "web_repeat_blocked"),
    false,
  );
});
test("web repeat state resets for the next user request", async () => {
  const fixture = webProvider(
    Array.from({ length: 3 }, (_, index) => [
      call("web_search", { query: "API docs" }, "s" + index),
    ]),
    undefined,
    [
      {
        toolCalls: [call("web_search", { query: "API docs" }, "new")],
        finishReason: "tool_calls",
      },
      { text: "Done again.", finishReason: "stop" },
    ],
  );
  await fixture.provider._sendChat("Find API documentation online");
  await fixture.provider._sendChat("Find API documentation online again");
  assert.equal(fixture.executions.length, 3);
  assert.equal(fixture.provider._history.at(-1).content, "Done again.");
});
test("fragment and default changes cannot bypass repeat limits", async () => {
  const fixture = webProvider([
    [call("web_fetch", { url: "https://example.test/page#a" }, "a")],
    [
      call(
        "web_fetch",
        { max_chars: 8000, url: "https://example.test/page#b" },
        "b",
      ),
    ],
    [call("web_fetch", { url: "https://example.test/page" }, "c")],
  ]);
  await fixture.provider._sendChat("Find API documentation online");
  assert.equal(fixture.executions.length, 2);
});
test("HTML preserves entities and code, excludes page chrome", async () => {
  const tools = loadTools(
    () =>
      "<html><head><title>Fixture</title></head>" +
      "<body><nav>Navigation</nav><main><h1>A &amp; B &#xAC00;</h1>" +
      "<pre>if (ready) {\n  run();\n}</pre><script>bad()</script></main>" +
      "<aside>Advertisement</aside><footer>Legal</footer></body></html>",
  );
  const result = await tools.web.handleWebTool("web_fetch", {
    url: "https://example.test/page",
  });
  assert.match(result.content[0].text, /A & B \uAC00/);
  assert.match(result.content[0].text, /\n  run\(\);\n/);
  assert.doesNotMatch(
    result.content[0].text,
    /Navigation|Advertisement|Legal|bad\(\)/,
  );
});
test("Naver blog main frame yields body instead of only a title", async () => {
  const tools = loadTools((options) =>
    options.path === "/fixture/123"
      ? '<title>Blog title</title><body><iframe id="mainFrame" ' +
        'src="/PostView.naver?blogId=fixture&amp;logNo=123"></iframe></body>'
      : '<body><div>Blog boilerplate</div><div class="se-main-container">' +
        "<p>Actual post body</p></div></body>",
  );
  const result = await tools.web.handleWebTool("web_fetch", {
    url: "https://blog.naver.com/fixture/123",
  });
  assert.equal(result.content[0].text, "Actual post body");
  assert.equal(tools.requests.length, 2);
  assert.equal(
    tools.requests[1].path,
    "/PostView.naver?blogId=fixture&logNo=123",
  );
});
test("page failures and invalid redirect schemes are explicit", async () => {
  const cases = [
    [{ statusCode: 404 }, "Not found", /HTTP 404/],
    [{ headers: { "content-type": "application/pdf" } }, "pdf", /content type/],
    [
      {},
      "<title>Title only</title><body>Title only</body>",
      /No readable body/,
    ],
    [
      { statusCode: 302, headers: { location: "file:///C:/private" } },
      "",
      /Unsupported redirect/,
    ],
    [
      { statusCode: 302, headers: { location: "http://[" } },
      "",
      /Invalid redirect/,
    ],
    [{ aborted: true }, "", /interrupted/],
  ];
  for (const [metadata, body, expected] of cases) {
    const tools = loadTools(
      () => body,
      {},
      undefined,
      () => metadata,
    );
    const result = await tools.web.handleWebTool("web_fetch", {
      url: "https://example.test/page",
    });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, expected);
  }
  const tools = loadTools(() => "Unexpected network use");
  for (const url of ["file:///C:/private", "not-a-url"]) {
    assert.equal(
      (await tools.web.handleWebTool("web_fetch", { url })).isError,
      true,
    );
  }
  assert.equal(tools.requests.length, 0);
});
test("compression and plain-text content remain readable", async () => {
  for (const [encoding, compress] of [
    ["gzip", zlib.gzipSync],
    ["deflate", zlib.deflateSync],
    ["br", zlib.brotliCompressSync],
  ]) {
    const tools = loadTools(
      () => compress("<body>Decoded page</body>"),
      {},
      undefined,
      () => ({ headers: { "content-encoding": encoding } }),
    );
    const result = await tools.web.handleWebTool("web_fetch", {
      url: "https://example.test/page",
    });
    assert.equal(result.content[0].text, "Decoded page");
  }
  const tools = loadTools(
    () => 'print("<example>")',
    {},
    undefined,
    () => ({ headers: { "content-type": "text/plain; charset=utf-8" } }),
  );
  const result = await tools.web.handleWebTool("web_fetch", {
    url: "https://example.test/code",
  });
  assert.equal(result.content[0].text, 'print("<example>")');
});
test("DuckDuckGo links and snippets stay correctly paired", async () => {
  const tools = loadTools(
    () =>
      '<div class="result web-result"><a href="//duckduckgo.com/l/' +
      '?uddg=https%3A%2F%2Fexample.test%2Fa%3Fx%3D1%26y%3D2&amp;rut=x" ' +
      'class="extra result__a">First &#xAC00;</a></div>' +
      '<div class="web-result result"><a href="https://example.test/b" ' +
      'class="result__a">Second</a><div class="result__snippet">' +
      "Second &amp; summary</div></div>",
  );
  const result = await tools.web.handleWebTool("web_search", {
    query: "API docs",
  });
  assert.equal(
    result.content[0].text,
    "[1] First \uAC00\nhttps://example.test/a?x=1&y=2\n\n" +
      "[2] Second\nhttps://example.test/b\nSecond & summary",
  );
});
test("blocked search is not an empty successful search", async () => {
  for (const [body, metadata, expected] of [
    ['<form action="anomaly.js">Challenge</form>', {}, /anti-bot/],
    ["Unavailable", { statusCode: 503 }, /HTTP 503/],
  ]) {
    const tools = loadTools(
      () => body,
      {},
      undefined,
      () => metadata,
    );
    const result = await tools.web.handleWebTool("web_search", {
      query: "API docs",
    });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, expected);
  }
  const tools = loadTools(() => "Unexpected network use");
  assert.equal(
    (await tools.web.handleWebTool("web_search", { query: " " })).isError,
    true,
  );
  assert.equal(tools.requests.length, 0);
});
test("YouTube page text is not presented as a video transcript", async () => {
  const tools = loadTools(() => "<body>Video page metadata</body>");
  const result = await tools.web.handleWebTool("web_fetch", {
    url: "https://www.youtube.com/watch?v=fixture",
  });
  assert.match(result.content[0].text, /NOT a video transcript/);
});
