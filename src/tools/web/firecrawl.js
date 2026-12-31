"use strict";

const https = require("https");
async function fetchPage(args, firecrawlKey) {
  return new Promise((resolve) => {
    const postData = JSON.stringify({ url: args.url, formats: ["markdown"] });
    const req = https.request(
      {
        hostname: "api.firecrawl.dev",
        path: "/v1/scrape",
        method: "POST",
        headers: {
          Authorization: `Bearer ${firecrawlKey}`,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(postData),
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          try {
            const j = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            if (j.success && j.data && j.data.markdown) {
              resolve({
                content: [
                  {
                    type: "text",
                    text: j.data.markdown.slice(0, args.max_chars || 80000),
                  },
                ],
              });
            } else {
              resolve({
                isError: true,
                content: [
                  {
                    type: "text",
                    text: "Firecrawl error: " + JSON.stringify(j),
                  },
                ],
              });
            }
          } catch (e) {
            resolve({
              isError: true,
              content: [
                { type: "text", text: "Firecrawl parse error: " + e.message },
              ],
            });
          }
        });
      },
    );
    req.on("error", (e) =>
      resolve({ isError: true, content: [{ type: "text", text: e.message }] }),
    );
    req.setTimeout(30000, () => {
      req.destroy();
      resolve({
        isError: true,
        content: [{ type: "text", text: "Firecrawl timed out" }],
      });
    });
    req.write(postData);
    req.end();
  });
}
module.exports = fetchPage;
