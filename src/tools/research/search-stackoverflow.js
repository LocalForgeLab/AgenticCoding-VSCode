"use strict";

const https = require("https");
const zlib = require("zlib");
async function searchStackoverflow(args) {
  return new Promise((resolve) => {
    const count = Math.min(args.count || 5, 10);
    const q = encodeURIComponent(args.query);
    const req = https.request(
      {
        hostname: "api.stackexchange.com",
        path:
          "/2.3/search/advanced?q=" +
          `${q}` +
          "&site=stackoverflow&pagesize=" +
          `${count}` +
          "&order=desc&sort=relevance&filte" +
          "r=withbody",
        method: "GET",
        headers: { "Accept-Encoding": "gzip" },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const buf = Buffer.concat(chunks);
          const decompress = (data) => {
            try {
              const j = JSON.parse(data);
              if (!j.items) {
                resolve({
                  isError: true,
                  content: [{ type: "text", text: "No results" }],
                });
                return;
              }
              const lines = j.items.slice(0, count).map((item, i) => {
                const tags = (item.tags || []).join(", ");
                const answered = item.is_answered ? "✓" : "○";
                return (
                  "[" +
                  `${i + 1}` +
                  "] " +
                  `${answered}` +
                  " " +
                  `${item.title}` +
                  " (" +
                  `${item.answer_count}` +
                  " answers)\nTags: " +
                  `${tags}` +
                  "\n" +
                  `${item.link}` +
                  ""
                );
              });
              resolve({
                content: [
                  { type: "text", text: lines.join("\n\n") || "(no results)" },
                ],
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
            zlib.gunzip(buf, (err, decoded) =>
              err
                ? resolve({
                    isError: true,
                    content: [{ type: "text", text: "Decompress error" }],
                  })
                : decompress(decoded.toString("utf8")),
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
        content: [{ type: "text", text: "Request timed out" }],
      });
    });
    req.end();
  });
}
module.exports = searchStackoverflow;
