"use strict";

const https = require("https");
async function searchGithub(args) {
  return new Promise((resolve) => {
    const type = args.type || "repositories";
    const count = Math.min(args.count || 5, 10);
    const q = encodeURIComponent(args.query);
    const req = https.request(
      {
        hostname: "api.github.com",
        path: `/search/${type}?q=${q}&per_page=${count}`,
        method: "GET",
        headers: {
          "User-Agent": "AgenticCoding/1.0",
          Accept: "application/vnd.github+json",
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          try {
            const j = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            if (!j.items) {
              resolve({
                isError: true,
                content: [{ type: "text", text: j.message || "No results" }],
              });
              return;
            }
            const lines = j.items.slice(0, count).map((item, i) => {
              if (type === "repositories")
                return (
                  "[" +
                  `${i + 1}` +
                  "] " +
                  `${item.full_name}` +
                  " ⭐" +
                  `${item.stargazers_count}` +
                  "\n" +
                  `${item.html_url}` +
                  "\n" +
                  `${item.description || ""}` +
                  ""
                );
              if (type === "code")
                return (
                  "[" +
                  `${i + 1}` +
                  "] " +
                  `${item.repository.full_name}` +
                  " — " +
                  `${item.path}` +
                  "\n" +
                  `${item.html_url}` +
                  ""
                );
              return (
                "[" +
                `${i + 1}` +
                "] " +
                `${item.title}` +
                " [" +
                `${item.state}` +
                "]\n" +
                `${item.html_url}` +
                "\n" +
                `${(item.body || "").slice(0, 200)}` +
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
module.exports = searchGithub;
