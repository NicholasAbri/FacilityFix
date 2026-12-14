const multer = require("multer");
const { isAllowedImageBuffer } = require("../utils/imageValidation");

// Image formats allowed by FacilityFix.
const allowedImageTypes = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

// Store the uploaded image temporarily in server memory.
const storage = multer.memoryStorage();

// Check the declared MIME type before accepting the file.
function fileFilter(req, file, callback) {
  if (!allowedImageTypes.includes(file.mimetype)) {
    return callback(
      new Error("Only JPG, PNG, WebP, HEIC and HEIF images are allowed."),
      false,
    );
  }

  callback(null, true);
}

// Configure Multer.
const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
    files: 1, // One photo per request
  },
});

// Handle upload errors and verify the actual file signature before continuing.
function handlePhotoUpload(req, res, next) {
  upload.single("photo")(req, res, (error) => {
    if (error) {
      if (error.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          message: "The photo must not exceed 5 MB.",
        });
      }

      return res.status(400).json({
        message: error.message || "Photo upload failed.",
      });
    }

    if (req.file && !isAllowedImageBuffer(req.file.buffer, req.file.mimetype)) {
      return res.status(400).json({
        message: "The uploaded file content does not match a supported JPG, PNG, WebP, HEIC or HEIF image.",
      });
    }

    next();
  });
}

module.exports = handlePhotoUpload;
