"use strict";

const { spawnSync } = require("node:child_process");

const YOUTUBE_ID_REGEX = new RegExp(
  "(?:youtu\\.be\\/|youtube\\.com\\/(?:watch\\?(?:.*&)?v=|embed\\/|v\\/|" +
    "shorts\\/))([a-zA-Z0-9_-]{11})",
  "i",
);

function extractVideoId(text) {
  if (!text || typeof text !== "string") return null;
  const match = text.match(YOUTUBE_ID_REGEX);
  return match ? match[1] : null;
}

const PYTHON_SCRIPT = [
  "import sys, json",
  "try:",
  "    sys.stdout.reconfigure(encoding='utf-8')",
  "    from youtube_transcript_api import YouTubeTranscriptApi",
  "    api = YouTubeTranscriptApi()",
  "    tracks = api.list(sys.argv[1])",
  "    t = None",
  "    for lang in ['ko', 'en']:",
  "        try:",
  "            t = tracks.find_transcript([lang]).fetch()",
  "            break",
  "        except Exception:",
  "            pass",
  "    if not t:",
  "        t = next(iter(tracks)).fetch()",
  "    texts = [x.text for x in t if x.text]",
  "    print(json.dumps(texts, ensure_ascii=False))",
  "except Exception:",
  "    sys.exit(1)",
].join("\n");

function fetchTranscript(videoId, options = {}) {
  if (!videoId || typeof videoId !== "string") return null;
  const timeout = options.timeout ?? 15000;
  const pythonBin = options.pythonPath || "python";
  try {
    const proc = spawnSync(pythonBin, ["-c", PYTHON_SCRIPT, videoId], {
      encoding: "utf8",
      timeout,
    });
    if (proc.status === 0 && proc.stdout) {
      const parsed = JSON.parse(proc.stdout);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.join(" ").replace(/\s+/g, " ").trim();
      }
    }
  } catch {}
  return null;
}

module.exports = { extractVideoId, fetchTranscript };
