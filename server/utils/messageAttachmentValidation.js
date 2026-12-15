const { isAllowedImageBuffer } = require("./imageValidation");

const MAX_ATTACHMENT_FILE_BYTES = 10 * 1024 * 1024;
const MAX_MESSAGE_ATTACHMENT_BYTES = 15 * 1024 * 1024;
const MAX_MESSAGE_ATTACHMENTS = 3;

const ALLOWED_MESSAGE_ATTACHMENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

function validateMessageAttachment(file) {
  if (!file || !Buffer.isBuffer(file.buffer)) {
    return "The attachment could not be read. Choose the file again.";
  }

  if (!ALLOWED_MESSAGE_ATTACHMENT_TYPES.has(file.mimetype)) {
    return "Only JPG, PNG, WebP images and PDF documents are supported.";
  }

  if (!file.size || file.size > MAX_ATTACHMENT_FILE_BYTES) {
    return "Each attachment must be smaller than 10 MB.";
  }

  if (file.mimetype === "application/pdf") {
    if (
      file.buffer.length < 5 ||
      file.buffer.toString("ascii", 0, 5) !== "%PDF-"
    ) {
      return "The selected PDF file is invalid.";
    }
  } else if (!isAllowedImageBuffer(file.buffer, file.mimetype)) {
    return "The image content does not match its declared file type.";
  }

  return "";
}

function validateMessageAttachments(files = []) {
  if (!Array.isArray(files)) {
    return "The attachments could not be read.";
  }

  if (files.length > MAX_MESSAGE_ATTACHMENTS) {
    return "Attach no more than 3 files to one message.";
  }

  const totalBytes = files.reduce((total, file) => total + (file?.size || 0), 0);
  if (totalBytes > MAX_MESSAGE_ATTACHMENT_BYTES) {
    return "Attachments must total 15 MB or less.";
  }

  for (const file of files) {
    const error = validateMessageAttachment(file);
    if (error) return error;
  }

  return "";
}

module.exports = {
  MAX_ATTACHMENT_FILE_BYTES,
  MAX_MESSAGE_ATTACHMENT_BYTES,
  MAX_MESSAGE_ATTACHMENTS,
  ALLOWED_MESSAGE_ATTACHMENT_TYPES,
  validateMessageAttachment,
  validateMessageAttachments,
};
