"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const { execFileSync } = require("child_process");

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"]);
const MAX_IMAGE_BYTES = 900 * 1024;
const MAX_IMAGE_DIM = 1920;

function getTempImageDir() {
  const dir = path.join(os.tmpdir(), "agentic-coding-images");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function optimizeImageFile(filePath, maxBytes = MAX_IMAGE_BYTES) {
  try {
    if (!fs.existsSync(filePath)) return filePath;
    const stat = fs.statSync(filePath);
    if (stat.size <= maxBytes) return filePath;
    const outPath = path.join(
      getTempImageDir(),
      `opt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`,
    );
    const pyScript = [
      "import sys",
      "from PIL import Image",
      "im = Image.open(sys.argv[1])",
      "im.thumbnail((int(sys.argv[3]), int(sys.argv[3])), Image.LANCZOS)",
      "if im.mode in ('RGBA', 'LA', 'P'):",
      "    bg = Image.new('RGB', im.size, (255, 255, 255))",
      "    if im.mode == 'P': im = im.convert('RGBA')",
      "    bg.paste(im, mask=im.split()[-1])",
      "    im = bg",
      "elif im.mode != 'RGB':",
      "    im = im.convert('RGB')",
      "im.save(sys.argv[2], 'JPEG', quality=86, optimize=True)",
    ].join("\n");
    execFileSync(
      "python",
      ["-c", pyScript, filePath, outPath, String(MAX_IMAGE_DIM)],
      { timeout: 8000, windowsHide: true },
    );
    if (fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
      return outPath;
    }
  } catch (_) {}
  return filePath;
}

function readImageAsDataUrl(filePath) {
  const optimized = optimizeImageFile(filePath);
  const ext = path.extname(optimized).toLowerCase();
  const mime =
    ext === ".png"
      ? "image/png"
      : ext === ".webp"
        ? "image/webp"
        : ext === ".gif"
          ? "image/gif"
          : "image/jpeg";
  const b64 = fs.readFileSync(optimized).toString("base64");
  return `data:${mime};base64,${b64}`;
}

function saveImageDataUrl(dataUrl) {
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return null;
  const rawExt = match[1].toLowerCase();
  const ext = rawExt === "jpeg" ? "jpg" : rawExt;
  const buffer = Buffer.from(match[2], "base64");
  const rand = Math.random().toString(36).slice(2, 8);
  const fileName = `img_${Date.now()}_${rand}.${ext}`;
  const targetPath = path.join(getTempImageDir(), fileName);
  fs.writeFileSync(targetPath, buffer);
  return optimizeImageFile(targetPath);
}

function formatImageAttachment(filePath) {
  return `[Attached Image: ${filePath}]\n(Vision processing required)`;
}

function stripOldImages(messages, activeTask) {
  return messages.map((msg) => {
    if (msg === activeTask || !Array.isArray(msg.content)) return msg;
    if (!msg.content.some((item) => item.type === "image_url")) return msg;
    const textParts = msg.content
      .filter((item) => item.type === "text" && item.text)
      .map((item) => item.text);
    const summary = textParts.length
      ? textParts.join("\n") + "\n[이전 첨부 이미지 생략됨]"
      : "[이전 첨부 이미지 생략됨]";
    return Object.assign({}, msg, { content: summary });
  });
}

module.exports = {
  IMAGE_EXTS,
  MAX_IMAGE_BYTES,
  getTempImageDir,
  optimizeImageFile,
  readImageAsDataUrl,
  saveImageDataUrl,
  formatImageAttachment,
  stripOldImages,
};
