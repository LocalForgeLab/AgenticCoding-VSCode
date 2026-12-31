"use strict";

const https = require("https");
const vscode = require("vscode");
const _searchBrave = require("./brave");
const { searchResults } = require("./html");
async function handleTool(args) {
  if (typeof args.query !== "string" || !args.query.trim()) {
    return {
      isError: true,
      content: [
        { type: "text", text: "web_search requires a nonempty query." },
      ],
    };
  }
  const cfg = vscode.workspace.getConfiguration("agenticCoding");
  const backend = cfg.get("searchBackend") || "duckduckgo";
  const braveKey = cfg.get("braveApiKey") || "";
  const count = Math.min(args.count || 5, 10);

  // Brave 백엔드가 설정돼 있으면 우선 사용
  if (backend === "brave" && braveKey) {
    return _searchBrave(args.query, count, braveKey);
  }

  // DuckDuckGo 폴백
  return new Promise((resolve) => {
    const q = encodeURIComponent(args.query);
    const req = https.request(
      {
        hostname: "html.duckduckgo.com",
        path: "/html/?q=" + q,
        method: "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; " +
            "Win64; x64) AppleWebKit/537.36 " +
            "(KHTML, like Gecko) Chrome/" +
            "124.0.0.0 Safari/537.36",
          Accept:
            "text/html,application/" +
            "xhtml+xml,application/" +
            "xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.7",
          "Accept-Encoding": "identity",
        },
      },
      (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume?.();
          resolve({
            isError: true,
            content: [
              {
                type: "text",
                text:
                  "Search HTTP " +
                  res.statusCode +
                  ". Do not treat this as no results.",
              },
            ],
          });
          return;
        }
        const chunks = [];
        let size = 0;
        res.on("error", (error) =>
          resolve({
            isError: true,
            content: [{ type: "text", text: error.message }],
          }),
        );
        res.on("aborted", () =>
          resolve({
            isError: true,
            content: [
              { type: "text", text: "Search response was interrupted" },
            ],
          }),
        );
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > 4 * 1024 * 1024) {
            req.destroy();
            resolve({
              isError: true,
              content: [
                {
                  type: "text",
                  text: "Search response exceeds the 4 MiB limit",
                },
              ],
            });
          } else chunks.push(chunk);
        });
        res.on("end", () => {
          if (size > 4 * 1024 * 1024) return;
          try {
            const html = Buffer.concat(chunks).toString("utf8");
            if (/anomaly-modal|anomaly\.js/i.test(html)) {
              resolve({
                isError: true,
                content: [
                  {
                    type: "text",
                    text:
                      "Search is blocked by an anti-bot challenge. " +
                      "Use a configured search backend or browser access; " +
                      "do not repeat this query.",
                  },
                ],
              });
              return;
            }
            const results = searchResults(html, count).map(
              (result, index) =>
                `[${index + 1}] ${result.title}\n${result.url}` +
                (result.snippet ? "\n" + result.snippet : ""),
            );
            const emptyPage =
              /class=["'][^"']*\b(?:no-results|result--no-result)/i.test(html);
            if (!results.length && !emptyPage) {
              resolve({
                isError: true,
                content: [{
                  type: "text",
                  text: "Unrecognized search response, not confirmed " +
                    "empty results. The service may be unavailable or its " +
                    "page format may have changed. Use another source " +
                    "or a configured search backend.",
                }],
              });
              return;
            }
            resolve({
              content: [
                { type: "text", text: results.join("\n\n") || "(no results)" },
              ],
            });
          } catch (e) {
            resolve({
              isError: true,
              content: [{ type: "text", text: "Parse error: " + e.message }],
            });
          }
        });
      },
    );
    req.on("error", (e) =>
      resolve({ isError: true, content: [{ type: "text", text: e.message }] }),
    );
    req.setTimeout(15000, () => {
      req.destroy();
      resolve({
        isError: true,
        content: [{ type: "text", text: "Search timed out" }],
      });
    });
    req.end();
  });
}
module.exports = handleTool;
