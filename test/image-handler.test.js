"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const {
  saveImageDataUrl,
  formatImageAttachment,
  stripOldImages,
  optimizeImageFile,
  getTempImageDir,
} = require("../src/chat/image-handler");
const { execFileSync } = require("node:child_process");

test("saveImageDataUrl decodes and writes image to disk", () => {
  const sampleBase64 =
    "data:image/png;base64," +
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ" +
    "AAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const filePath = saveImageDataUrl(sampleBase64);
  assert.ok(filePath);
  assert.ok(fs.existsSync(filePath));
  assert.equal(path.extname(filePath), ".png");
  fs.unlinkSync(filePath);
});

test("optimizeImageFile compresses oversized images automatically", () => {
  const largePng = path.join(getTempImageDir(), "test_large.png");
  const py = [
    "from PIL import Image",
    "import numpy as np, sys",
    "arr = np.random.randint(0, 255, (1400, 1400, 3), dtype='uint8')",
    "Image.fromarray(arr).save(sys.argv[1], 'PNG')",
  ].join("\n");
  execFileSync("python", ["-c", py, largePng]);
  const origSize = fs.statSync(largePng).size;
  assert.ok(origSize > 900 * 1024);

  const optimized = optimizeImageFile(largePng, 500 * 1024);
  assert.ok(fs.existsSync(optimized));
  const optSize = fs.statSync(optimized).size;
  assert.ok(optSize < origSize);

  if (fs.existsSync(largePng)) fs.unlinkSync(largePng);
  if (optimized !== largePng && fs.existsSync(optimized)) {
    fs.unlinkSync(optimized);
  }
});

test("formatImageAttachment formats attachment string correctly", () => {
  const formatted = formatImageAttachment("C:\\dummy\\test.png");
  assert.equal(
    formatted,
    "[Attached Image: C:\\dummy\\test.png]\n(Vision processing required)",
  );
});

test("stripOldImages removes historical image_url payloads", () => {
  const oldMsg = {
    role: "user",
    content: [
      { type: "text", text: "첫 번째 사진" },
      { type: "image_url", image_url: { url: "data:image/png;base64,AAA" } },
    ],
  };
  const currentMsg = {
    role: "user",
    content: [
      { type: "text", text: "두 번째 사진" },
      { type: "image_url", image_url: { url: "data:image/png;base64,BBB" } },
    ],
  };
  const out = stripOldImages([oldMsg, currentMsg], currentMsg);
  assert.equal(typeof out[0].content, "string");
  assert.match(out[0].content, /이전 첨부 이미지 생략됨/);
  assert.equal(Array.isArray(out[1].content), true);
  assert.equal(out[1].content[1].type, "image_url");
});
