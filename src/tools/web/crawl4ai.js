"use strict";

const https = require("https");
const http = require("http");
async function fetchPage(args, crawl4aiUrl) {
  return new Promise((resolve) => {
    try {
      const u = new URL(crawl4aiUrl);
      const lib = u.protocol === "https:" ? https : http;
      // Send both to cover different API versions.
      const postData = JSON.stringify({ urls: args.url, url: args.url });
      const req = lib.request(
        {
          hostname: u.hostname,
          port: u.port || (u.protocol === "https:" ? 443 : 80),
          path: u.pathname,
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(postData),
          },
        },
        (res) => {
          const chunks = [];
          res.on("data", (c) => chunks.push(c));
          res.on("end", () => {
            try {
              const text = Buffer.concat(chunks).toString("utf8");
              const j = JSON.parse(text);
              const md =
                j.results?.[0]?.markdown || j.markdown || j.text || text;
              resolve({
                content: [
                  { type: "text", text: md.slice(0, args.max_chars || 80000) },
                ],
              });
            } catch (e) {
              const raw = Buffer.concat(chunks).toString("utf8");
              resolve({
                content: [
                  { type: "text", text: raw.slice(0, args.max_chars || 80000) },
                ],
              });
            }
          });
        },
      );
      req.on("error", (e) =>
        resolve({
          isError: true,
          content: [{ type: "text", text: e.message }],
        }),
      );
      req.setTimeout(30000, () => {
        req.destroy();
        resolve({
          isError: true,
          content: [{ type: "text", text: "Crawl4AI timed out" }],
        });
      });
      req.write(postData);
      req.end();
    } catch (e) {
      resolve({ isError: true, content: [{ type: "text", text: e.message }] });
    }
  });
}
module.exports = fetchPage;
