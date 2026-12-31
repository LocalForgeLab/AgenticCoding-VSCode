"use strict";

const https = require("https");
const zlib = require("zlib");
/*
── Brave Search 백엔드
──────────────────────────────────────────────────────
*/
function _searchBrave(query, count, apiKey) {
  return new Promise((resolve) => {
    const q = encodeURIComponent(query);
    const req = https.request(
      {
        hostname: "api.search.brave.com",
        path: `/res/v1/web/search?q=${q}&count=${count}&search_lang=ko`,
        method: "GET",
        headers: {
          Accept: "application/json",
          "Accept-Encoding": "gzip",
          "X-Subscription-Token": apiKey,
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const buf = Buffer.concat(chunks);
          const decompress = (raw) => {
            try {
              const j = JSON.parse(raw);
              const items = j.web?.results || [];
              if (!items.length) {
                resolve({
                  isError: true,
                  content: [{ type: "text", text: "(Brave 결과 없음)" }],
                });
                return;
              }
              const lines = items
                .slice(0, count)
                .map(
                  (r, i) =>
                    "[" +
                    `${i + 1}` +
                    "] " +
                    `${r.title}` +
                    "\n" +
                    `${r.url}` +
                    "" +
                    `${r.description ? "\n" + r.description : ""}` +
                    "",
                );
              resolve({
                content: [{ type: "text", text: lines.join("\n\n") }],
              });
            } catch (e) {
              resolve({
                isError: true,
                content: [{ type: "text", text: "Parse error: " + e.message }],
              });
            }
          };
          const enc = (res.headers["content-encoding"] || "").toLowerCase();
          if (enc === "gzip") {
            zlib.gunzip(buf, (err, d) =>
              err
                ? resolve({
                    isError: true,
                    content: [{ type: "text", text: "Decompress error" }],
                  })
                : decompress(d.toString("utf8")),
            );
          } else {
            decompress(buf.toString("utf8"));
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
        content: [{ type: "text", text: "Brave search timed out" }],
      });
    });
    req.end();
  });
}
module.exports = _searchBrave;
