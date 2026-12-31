"use strict";

const https = require("https");
const http = require("http");
const zlib = require("zlib");
const vscode = require("vscode");
const { pageContent } = require("./html");
const failure = (text) => ({
  isError: true,
  content: [{ type: "text", text }],
});
async function handleTool(args) {
  let initial;
  try {
    initial = new URL(args.url);
    if (!["http:", "https:"].includes(initial.protocol)) {
      return failure("web_fetch requires an HTTP or HTTPS URL.");
    }
  } catch {
    return failure("web_fetch requires a valid HTTP or HTTPS URL.");
  }
  const cfg = vscode.workspace.getConfiguration("agenticCoding");
  const firecrawlKey = cfg.get("firecrawlApiKey") || "";
  const crawl4aiUrl = cfg.get("crawl4aiUrl") || "";
  if (crawl4aiUrl) {
    return require("./crawl4ai")(args, crawl4aiUrl);
  }
  if (firecrawlKey) {
    return require("./firecrawl")(args, firecrawlKey);
  }
  const maxChars =
    Number.isFinite(args.max_chars) && args.max_chars > 0
      ? Math.floor(args.max_chars)
      : 8000;
  const youtube = require("./youtube");
  const videoId = youtube.extractVideoId(initial.href);
  if (videoId) {
    const transcript = youtube.fetchTranscript(videoId);
    if (transcript) {
      const truncated = transcript.length > maxChars ? "\n[truncated]" : "";
      return {
        content: [
          {
            type: "text",
            text:
              "[YouTube Video Transcript: " +
              initial.href +
              "]\n" +
              transcript.slice(0, maxChars) +
              truncated,
          },
        ],
      };
    }
  }
  return new Promise((resolve) => {
    function processHtml(html, maxChars, urlStr, hops) {
      const url = new URL(urlStr);
      const page = pageContent(html);
      if (url.hostname === "blog.naver.com" && page.frame) {
        const frame = new URL(page.frame, url);
        if (
          frame.hostname === url.hostname &&
          ["http:", "https:"].includes(frame.protocol)
        ) {
          fetchUrl(frame.href, hops + 1);
          return;
        }
      }
      if (!page.text || page.text.trim() === page.title.trim()) {
        resolve(
          failure(
            "No readable body at " +
              url.href +
              ". The page may need JavaScript, login or browser access. " +
              "Use another source or browser access; do not repeat this URL.",
          ),
        );
        return;
      }
      const prefix =
        /(^|\.)youtube\.com$/.test(url.hostname) || url.hostname === "youtu.be"
          ? "[YouTube page text only; NOT a video transcript.]\n"
          : "";
      const truncated = page.text.length > maxChars ? "\n[truncated]" : "";
      resolve({
        content: [
          {
            type: "text",
            text: prefix + page.text.slice(0, maxChars) + truncated,
          },
        ],
      });
    }
    function fetchUrl(urlStr, hops) {
      if (hops > 5) {
        resolve({
          isError: true,
          content: [{ type: "text", text: "Too many redirects" }],
        });
        return;
      }
      try {
        const u = new URL(urlStr);
        if (!["http:", "https:"].includes(u.protocol)) {
          resolve(failure("Unsupported redirect protocol: " + u.protocol));
          return;
        }
        const lib = u.protocol === "https:" ? https : http;
        const req = lib.request(
          {
            hostname: u.hostname,
            port: u.port || (u.protocol === "https:" ? 443 : 80),
            path: u.pathname + u.search,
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
              "Accept-Encoding": "gzip, deflate",
            },
          },
          (res) => {
            if (
              res.statusCode >= 300 &&
              res.statusCode < 400 &&
              res.headers.location
            ) {
              res.resume?.();
              try {
                fetchUrl(new URL(res.headers.location, urlStr).href, hops + 1);
              } catch (error) {
                resolve(failure("Invalid redirect: " + error.message));
              }
              return;
            }
            if (res.statusCode < 200 || res.statusCode >= 300) {
              res.resume?.();
              resolve(failure("HTTP " + res.statusCode + " at " + urlStr));
              return;
            }
            const type = res.headers["content-type"] || "";
            if (type && !/text\/|html|json|xml/i.test(type)) {
              res.resume?.();
              resolve(failure("Unsupported page content type: " + type));
              return;
            }
            const maxChars =
              Number.isFinite(args.max_chars) && args.max_chars > 0
                ? Math.floor(args.max_chars)
                : 8000;
            const chunks = [];
            let size = 0;
            res.on("error", (error) => resolve(failure(error.message)));
            res.on("aborted", () =>
              resolve(failure("Response was interrupted")),
            );
            res.on("data", (chunk) => {
              size += chunk.length;
              if (size > 4 * 1024 * 1024) {
                req.destroy();
                resolve(failure("Page exceeds the 4 MiB download limit"));
              } else chunks.push(chunk);
            });
            res.on("end", () => {
              if (size > 4 * 1024 * 1024) return;
              const buf = Buffer.concat(chunks);
              const enc = (res.headers["content-encoding"] || "").toLowerCase();
              function processBuffer(buffer) {
                try {
                  const charset = /charset=["']?([^\s;"']+)/i.exec(type)?.[1];
                  const html = new TextDecoder(charset || "utf-8").decode(
                    buffer,
                  );
                  if (type && !/html/i.test(type)) {
                    resolve({
                      content: [
                        {
                          type: "text",
                          text:
                            html.slice(0, maxChars) +
                            (html.length > maxChars ? "\n[truncated]" : ""),
                        },
                      ],
                    });
                  } else processHtml(html, maxChars, urlStr, hops);
                } catch (error) {
                  resolve(failure("Page decode error: " + error.message));
                }
              }
              const decode = {
                gzip: zlib.gunzip,
                deflate: zlib.inflate,
                br: zlib.brotliDecompress,
              }[enc];
              if (decode) {
                decode(
                  buf,
                  { maxOutputLength: 4 * 1024 * 1024 },
                  (error, decoded) =>
                    error
                      ? resolve(failure("Decompress error: " + error.message))
                      : processBuffer(decoded),
                );
              } else if (enc && enc !== "identity") {
                resolve(failure("Unsupported content encoding: " + enc));
              } else processBuffer(buf);
            });
          },
        );
        req.on("error", (e) =>
          resolve({
            isError: true,
            content: [{ type: "text", text: e.message }],
          }),
        );
        req.setTimeout(20000, () => {
          req.destroy();
          resolve({
            isError: true,
            content: [{ type: "text", text: "Request timed out" }],
          });
        });
        req.end();
      } catch (e) {
        resolve({
          isError: true,
          content: [{ type: "text", text: e.message }],
        });
      }
    }
    fetchUrl(initial.href, 0);
  });
}
module.exports = handleTool;
