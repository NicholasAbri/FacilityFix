const multer = require("multer");
const {
  MAX_ATTACHMENT_FILE_BYTES,
  MAX_MESSAGE_ATTACHMENTS,
  ALLOWED_MESSAGE_ATTACHMENT_TYPES,
  validateMessageAttachments,
} = require("../utils/messageAttachmentValidation");

const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter(req, file, callback) {
    if (!ALLOWED_MESSAGE_ATTACHMENT_TYPES.has(file.mimetype)) {
      return callback(
        new Error("Only JPG, PNG, WebP images and PDF documents are supported."),
        false,
      );
    }

    return callback(null, true);
  },
  limits: {
    fileSize: MAX_ATTACHMENT_FILE_BYTES,
    files: MAX_MESSAGE_ATTACHMENTS,
  },
});

function uploadMessageAttachments(req, res, next) {
  upload.array("attachments", MAX_MESSAGE_ATTACHMENTS)(req, res, (error) => {
    if (error) {
      const message = error.code === "LIMIT_FILE_SIZE"
        ? "Each attachment must be smaller than 10 MB."
        : error.code === "LIMIT_FILE_COUNT"
          ? "Attach no more than 3 files to one message."
          : error.message || "Message attachment upload failed.";

      return res.status(400).json({ message });
    }

    const validationError = validateMessageAttachments(req.files || []);
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    return next();
  });
}

module.exports = uploadMessageAttachments;
