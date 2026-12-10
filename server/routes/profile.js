const express = require("express");

const User = require("../models/User");
const ReporterAuthorization = require("../models/ReporterAuthorization");
const RepairerAuthorization = require("../models/RepairerAuthorization");
const ProfilePhotoRequest = require("../models/ProfilePhotoRequest");

const { requireAuth } = require("../middleware/auth");
const uploadProfilePhoto = require("../middleware/upload");
const { cloudinary, cloudinaryConfigured } = require("../config/cloudinary");

const router = express.Router();

router.use(requireAuth);

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]*[a-z0-9]$/;

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    username: user.username || "",
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    profilePhotoUrl: user.profilePhotoUrl || "",
  };
}

function uploadPhotoBuffer(buffer) {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "facilityfix/profiles",
        resource_type: "image",
        allowed_formats: ["jpg", "jpeg", "png", "webp"],
      },
      (error, result) => {
        if (error) return reject(error);

        if (!result || !result.secure_url || !result.public_id) {
          return reject(new Error("Cloudinary did not return a complete image."));
        }

        resolve(result);
      },
    );

    uploadStream.end(buffer);
  });
}

async function removeCloudinaryPhoto(publicId) {
  if (!publicId || !cloudinaryConfigured) return;

  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch (error) {
    console.error("Profile photo cleanup failed:", error.message);
  }
}

// ========================================
// GET THE SIGNED-IN USER'S PROFILE
// ========================================

router.get("/", async (req, res) => {
  try {
    const pendingRequest = await ProfilePhotoRequest.findOne({
      user: req.user._id,
      status: "pending",
    }).select("photoUrl status createdAt");

    return res.json({
      user: publicUser(req.user),
      pendingPhotoRequest: pendingRequest
        ? {
            photoUrl: pendingRequest.photoUrl,
            status: pendingRequest.status,
            requestedAt: pendingRequest.createdAt,
          }
        : null,
    });
  } catch (error) {
    console.error("Fetching profile failed:", error.message);

    return res.status(500).json({
      message: "Unable to load your profile.",
    });
  }
});

// ========================================
// UPDATE NAME AND USERNAME
// ========================================

router.patch("/", async (req, res) => {
  try {
    const body = req.body || {};
    const updates = {};

    if (Object.prototype.hasOwnProperty.call(body, "name")) {
      const name =
        typeof body.name === "string"
          ? body.name.trim().replace(/\s+/g, " ")
          : "";

      if (!name || name.length > 100) {
        return res.status(400).json({
          message: "Your full name is required and must not exceed 100 characters.",
        });
      }

      updates.name = name;
    }

    if (Object.prototype.hasOwnProperty.call(body, "username")) {
      const username =
        typeof body.username === "string"
          ? body.username.trim().toLowerCase()
          : "";

      if (
        username.length < 3 ||
        username.length > 24 ||
        !USERNAME_PATTERN.test(username)
      ) {
        return res.status(400).json({
          message:
            "Username must be 3–24 characters, start and end with a letter or number, and contain only letters, numbers, dots, underscores or hyphens.",
        });
      }

      const existingUsername = await User.findOne({
        username,
        _id: { $ne: req.user._id },
      }).select("_id");

      if (existingUsername) {
        return res.status(409).json({
          message: "That username is already in use. Choose another one.",
        });
      }

      updates.username = username;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        message: "Make at least one profile change before saving.",
      });
    }

    Object.assign(req.user, updates);
    await req.user.save();

    // Keep the manager's authorization lists in sync with a user's active name.
    if (updates.name && req.user.role === "reporter") {
      await ReporterAuthorization.updateOne(
        { registeredUser: req.user._id },
        { $set: { name: updates.name } },
      );
    }

    if (updates.name && req.user.role === "repairer") {
      await RepairerAuthorization.updateOne(
        { registeredUser: req.user._id },
        { $set: { name: updates.name } },
      );
    }

    return res.json({
      message: "Your profile has been updated.",
      user: publicUser(req.user),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "That username is already in use. Choose another one.",
      });
    }

    console.error("Updating profile failed:", error.message);

    return res.status(500).json({
      message: "Unable to update your profile.",
    });
  }
});

// ========================================
// UPLOAD OR REQUEST A PROFILE PHOTO
// ========================================

router.post("/photo", uploadProfilePhoto, async (req, res) => {
  let uploadedPublicId = null;

  try {
    if (!req.file) {
      return res.status(400).json({
        message: "Choose a JPG, PNG or WebP photo to upload.",
      });
    }

    if (!cloudinaryConfigured) {
      return res.status(503).json({
        message: "Profile photo uploads are not configured yet.",
      });
    }

    const isManager = req.user.role === "manager";

    if (!isManager) {
      const pendingRequest = await ProfilePhotoRequest.findOne({
        user: req.user._id,
        status: "pending",
      }).select("_id");

      if (pendingRequest) {
        return res.status(409).json({
          message:
            "You already have a profile photo waiting for manager approval.",
        });
      }
    }

    const uploadedPhoto = await uploadPhotoBuffer(req.file.buffer);
    uploadedPublicId = uploadedPhoto.public_id;

    if (isManager) {
      const previousPublicId = req.user.profilePhotoPublicId;

      req.user.profilePhotoUrl = uploadedPhoto.secure_url;
      req.user.profilePhotoPublicId = uploadedPhoto.public_id;
      await req.user.save();

      await removeCloudinaryPhoto(previousPublicId);

      return res.json({
        message: "Your profile photo has been updated.",
        user: publicUser(req.user),
      });
    }

    const photoRequest = await ProfilePhotoRequest.create({
      user: req.user._id,
      photoUrl: uploadedPhoto.secure_url,
      photoPublicId: uploadedPhoto.public_id,
    });

    return res.status(201).json({
      message:
        "Your new profile photo has been submitted for manager approval. Your current photo will remain active until it is approved.",
      pendingPhotoRequest: {
        photoUrl: photoRequest.photoUrl,
        status: photoRequest.status,
        requestedAt: photoRequest.createdAt,
      },
    });
  } catch (error) {
    await removeCloudinaryPhoto(uploadedPublicId);

    if (error.code === 11000) {
      return res.status(409).json({
        message:
          "You already have a profile photo waiting for manager approval.",
      });
    }

    console.error("Profile photo upload failed:", error.message);

    return res.status(500).json({
      message: "Unable to upload your profile photo.",
    });
  }
});

module.exports = router;
