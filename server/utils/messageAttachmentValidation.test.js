const test = require("node:test");
const assert = require("node:assert/strict");

const {
  validateMessageAttachment,
  validateMessageAttachments,
  MAX_ATTACHMENT_FILE_BYTES,
} = require("./messageAttachmentValidation");

test("accepts a correctly signed PDF", () => {
  const buffer = Buffer.from("%PDF-1.7\nexample");
  assert.equal(
    validateMessageAttachment({
      buffer,
      size: buffer.length,
      mimetype: "application/pdf",
    }),
    "",
  );
});

test("rejects a PDF without a PDF signature", () => {
  const buffer = Buffer.from("not a PDF");
  assert.match(
    validateMessageAttachment({
      buffer,
      size: buffer.length,
      mimetype: "application/pdf",
    }),
    /PDF file is invalid/,
  );
});

test("rejects an unsupported attachment type", () => {
  assert.match(
    validateMessageAttachment({
      buffer: Buffer.from("test"),
      size: 4,
      mimetype: "text/plain",
    }),
    /Only JPG, PNG, WebP images and PDF/,
  );
});

test("rejects a file above the individual size limit", () => {
  assert.match(
    validateMessageAttachment({
      buffer: Buffer.alloc(1),
      size: MAX_ATTACHMENT_FILE_BYTES + 1,
      mimetype: "application/pdf",
    }),
    /10 MB or less/,
  );
});

test("accepts a file exactly at the individual size limit", () => {
  assert.equal(
    validateMessageAttachment({
      buffer: Buffer.from("%PDF-1.7"),
      size: MAX_ATTACHMENT_FILE_BYTES,
      mimetype: "application/pdf",
    }),
    "",
  );
});

test("limits each message to three attachments", () => {
  const files = [1, 2, 3, 4].map(() => ({
    buffer: Buffer.from("%PDF-1.7"),
    size: 8,
    mimetype: "application/pdf",
  }));

  assert.match(validateMessageAttachments(files), /no more than 3 files/);
});

test("accepts an empty attachment list for text-only messages", () => {
  assert.equal(validateMessageAttachments([]), "");
});
