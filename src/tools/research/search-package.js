"use strict";

const https = require("https");
async function searchPackage(args) {
  return new Promise((resolve) => {
    const registry = (args.registry || "npm").toLowerCase();
    const q = encodeURIComponent(args.query);
    let hostname, reqPath;
    if (registry === "pypi") {
      hostname = "pypi.org";
      reqPath = `/pypi/${args.query}/json`;
    } else {
      hostname = "registry.npmjs.org";
      reqPath = `/-/v1/search?text=${q}&size=5`;
    }
    const req = https.request(
      {
        hostname,
        path: reqPath,
        method: "GET",
        headers: {
          "User-Agent": "AgenticCoding/1.0",
          Accept: "application/json",
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          try {
            const j = JSON.parse(Buffer.concat(chunks).toString("utf8"));
            let text;
            if (registry === "pypi") {
              text = j.info
                ? "📦 " +
                  `${j.info.name}` +
                  " " +
                  `${j.info.version}` +
                  "\n" +
                  `${j.info.summary || ""}` +
                  "\nHomepage: " +
                  `${j.info.home_page || j.info.project_url || "N/A"}` +
                  "\nLicense: " +
                  `${j.info.license || "N/A"}` +
                  "\nAuthor: " +
                  `${j.info.author || "N/A"}` +
                  ""
                : "(package not found)";
            } else {
              const items = (j.objects || []).slice(0, 5).map((o, i) => {
                const p = o.package;
                const packageUrl =
                  p.links?.npm || "https://www.npmjs.com/package/" + p.name;
                return (
                  "[" +
                  `${i + 1}` +
                  "] " +
                  `${p.name}` +
                  " v" +
                  `${p.version}` +
                  "\n" +
                  `${p.description || ""}` +
                  "\n" +
                  `${packageUrl}` +
                  ""
                );
              });
              text = items.join("\n\n") || "(no results)";
            }
            resolve({ content: [{ type: "text", text }] });
          } catch (e) {
            if (registry === "pypi" && e instanceof SyntaxError)
              resolve({
                content: [
                  { type: "text", text: "(package not found on PyPI)" },
                ],
              });
            else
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
module.exports = searchPackage;
