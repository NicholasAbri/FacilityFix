const multer = require("multer");

// Image formats allowed by FacilityFix.
const allowedImageTypes = ["image/jpeg", "image/png", "image/webp"];

// Store the uploaded image temporarily in server memory.
const storage = multer.memoryStorage();

// Check the file before accepting it.
function fileFilter(req, file, callback) {
  if (!allowedImageTypes.includes(file.mimetype)) {
    return callback(
      new Error("Only JPG, PNG, and WebP images are allowed."),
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
    files: 1, // One photo per ticket
  },
});

// Handle upload errors and pass valid requests forward.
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

    next();
  });
}

module.exports = handlePhotoUpload;
