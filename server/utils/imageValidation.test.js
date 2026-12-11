const test = require("node:test");
const assert = require("node:assert/strict");

const { isAllowedImageBuffer } = require("./imageValidation");

test("accepts JPEG content with a JPEG MIME type", () => {
  const image = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  assert.equal(isAllowedImageBuffer(image, "image/jpeg"), true);
});

test("accepts PNG content with a PNG MIME type", () => {
  const image = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  assert.equal(isAllowedImageBuffer(image, "image/png"), true);
});

test("accepts WebP content with a WebP MIME type", () => {
  const image = Buffer.from("RIFFxxxxWEBP", "ascii");
  assert.equal(isAllowedImageBuffer(image, "image/webp"), true);
});

test("rejects a MIME type that does not match the file signature", () => {
  const fakePng = Buffer.from("not an image", "utf8");
  assert.equal(isAllowedImageBuffer(fakePng, "image/png"), false);
});

test("rejects unsupported types and non-buffer input", () => {
  assert.equal(isAllowedImageBuffer(Buffer.from("GIF89a"), "image/gif"), false);
  assert.equal(isAllowedImageBuffer("not a buffer", "image/jpeg"), false);
  assert.equal(isAllowedImageBuffer(Buffer.alloc(0), "image/jpeg"), false);
});
