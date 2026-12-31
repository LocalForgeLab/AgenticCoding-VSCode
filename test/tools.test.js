"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { EventEmitter } = require("node:events");
const { getBuiltinToolDefs } = require("../src/mcp/tool-defs");
const { loadTools } = require("./helpers/tools");
test(
  "tool schemas retain all builtin " + "names and unique definitions",
  () => {
    const tools = loadTools(() => ({}));
    const expected = [
      ...tools.fs.FS_TOOL_NAMES,
      ...tools.web.WEB_TOOL_NAMES,
      ...tools.research.RESEARCH_TOOL_NAMES,
    ];
    const actual = getBuiltinToolDefs().map((tool) => tool.function.name);
    assert.deepEqual(actual, expected);
    assert.equal(new Set(actual).size, actual.length);
  },
);
test(
  "filesystem routing preserves " + "read, write, edit, grep and glob",
  async (context) => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "agentic-tools-"));
    context.after(() => fs.rmSync(folder, { recursive: true, force: true }));
    const { handleFsTool } = loadTools(() => ({})).fs;
    const file = path.join(folder, "sample.txt");
    await handleFsTool("write_file", {
      path: file,
      content: "first\nsecond\n",
    });
    const read = await handleFsTool("read_file", {
      path: file,
      offset: 2,
      limit: 1,
    });
    assert.equal(read.content[0].text, "second");
    await handleFsTool("edit_file", {
      path: file,
      old_string: "second",
      new_string: "updated",
    });
    const grep = await handleFsTool("grep_files", {
      path: folder,
      pattern: "updated",
    });
    assert.equal(grep.content[0].text, "sample.txt:2: updated");
    const glob = await handleFsTool("glob_files", {
      path: folder,
      pattern: "*.txt",
    });
    assert.equal(glob.content[0].text, "sample.txt");
    const listing = await handleFsTool("list_dir", { path: folder });
    assert.equal(listing.content[0].text, "sample.txt");
    const record = await handleFsTool("record_task", {
      workspace_dir: folder,
      title: "테스트_작업",
      overview: "개요 설명",
      background: "배경 설명",
      files: ["sample.txt: 내용 수정"],
      results: "테스트 성공",
    });
    assert.match(record.content[0].text, /작업기록이 성공적으로 저장/);
    const recFiles = fs.readdirSync(path.join(folder, "작업기록"));
    assert.equal(recFiles.length, 1);
    assert.match(recFiles[0], /테스트_작업\.md$/);
    const diag = await handleFsTool("get_workspace_errors", {});
    assert.match(diag.content[0].text, /진단 API를 사용할 수 없습니다|문제/);
    assert.equal(await handleFsTool("unknown", {}), undefined);
  },
);
test("file tools reject URLs and missing paths", async () => {
  const { handleFsTool } = loadTools(() => ({})).fs;
  for (const name of ["read_file", "write_file", "list_dir"]) {
    const result = await handleFsTool(name, {
      path: "https://blog.naver.com/fixture/123",
    });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, /Use web_fetch/);
    assert.doesNotMatch(result.content[0].text, /ENOENT/);
    assert.equal((await handleFsTool(name, {})).isError, true);
  }
});
test("terminal routing preserves command, cwd and output", async () => {
  let recorded;
  const spawn = (command, args, options) => {
    recorded = { command, args, options };
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    queueMicrotask(() => {
      child.stdout.emit("data", Buffer.from("fixture output"));
      child.emit("close", 0);
    });
    return child;
  };
  const { handleFsTool } = loadTools(() => ({}), {}, spawn).fs;
  const result = await handleFsTool("run_terminal", {
    command: "fixture-command",
    cwd: os.tmpdir(),
  });
  assert.equal(recorded.command, "fixture-command");
  assert.equal(recorded.options.cwd, os.tmpdir());
  assert.equal(recorded.options.shell, true);
  assert.equal(result.content[0].text, "fixture output");
});
test(
  "all research services retain " + "their dispatch and result " + "formatting",
  async () => {
    const fixture = {
      items: [
        {
          full_name: "owner/repo",
          stargazers_count: 1,
          html_url: "https://example.test/repo",
          title: "Fixture question",
          tags: ["javascript"],
          answer_count: 2,
          is_answered: true,
          link: "https://example.test/question",
          name: "Ada Fixture",
          dynasty: "Fixture era",
          birthYear: "1000",
          deathYear: "1050",
        },
      ],
      objects: [
        {
          package: {
            name: "fixture-package",
            version: "1.0.0",
            description: "Fixture package",
            links: { npm: "https://example.test/pkg" },
          },
        },
      ],
      query: {
        search: [{ title: "Fixture article", snippet: "Fixture summary" }],
      },
      title: "Fixture article",
      extract: "A sufficiently long fixture article summary.",
      description: "Fixture description",
      content_urls: { desktop: { page: "https://example.test/wiki" } },
    };
    const tools = loadTools(() => fixture);
    for (const [name, expected] of [
      ["search_github", "owner/repo"],
      ["search_stackoverflow", "Fixture question"],
      ["search_package", "fixture-package"],
    ]) {
      const result = await tools.research.handleResearchTool(name, {
        query: "fixture",
        name: "fixture",
        count: 1,
      });
      assert.equal(result.isError, undefined, name);
      assert.ok(result.content[0].text.includes(expected), name);
    }
    assert.equal(tools.requests.length, 3);
    for (const name of ["search_wikipedia", "search_ko_person", "find_person"])
      assert.equal(
        await tools.research.handleResearchTool(name, {}),
        undefined,
      );
    assert.equal(
      await tools.research.handleResearchTool("unknown", {}),
      undefined,
    );
  },
);
test("web routing preserves Brave and direct page-fetch results", async () => {
  const tools = loadTools(
    (options) =>
      options.hostname === "api.search.brave.com"
        ? {
            web: {
              results: [
                { title: "Fixture title", url: "https://example.test" },
              ],
            },
          }
        : "<html><body>Fixture page</body></html>",
    { searchBackend: "brave", braveApiKey: "fixture-key" },
  );
  const search = await tools.web.handleWebTool("web_search", {
    query: "fixture",
  });
  assert.equal(
    search.content[0].text,
    "[1] Fixture title\nhttps://example.test",
  );
  assert.equal(
    tools.requests[0].headers["X-Subscription-Token"],
    "fixture-key",
  );
  const page = await tools.web.handleWebTool("web_fetch", {
    url: "https://example.test/page",
  });
  assert.equal(page.content[0].text, "Fixture page");
  assert.equal(await tools.web.handleWebTool("unknown", {}), undefined);
});
test(
  "web routing preserves Crawl4AI " + "priority and Firecrawl fallback",
  async () => {
    for (const config of [
      {
        crawl4aiUrl: "http://fixture.test/crawl",
        firecrawlApiKey: "fixture-key",
      },
      { firecrawlApiKey: "fixture-key" },
    ]) {
      const tools = loadTools(
        () => ({
          success: true,
          results: [{ markdown: "Fixture crawl" }],
          data: { markdown: "Fixture crawl" },
        }),
        config,
      );
      const result = await tools.web.handleWebTool("web_fetch", {
        url: "https://example.test",
        max_chars: 7,
      });
      assert.equal(result.content[0].text, "Fixture");
      assert.equal(tools.requests.length, 1);
      assert.equal(
        tools.requests[0].hostname,
        config.crawl4aiUrl ? "fixture.test" : "api.firecrawl.dev",
      );
    }
  },
);
