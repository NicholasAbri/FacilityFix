const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    // Optional until existing accounts choose a unique username in their profile.
    username: {
      type: String,
      lowercase: true,
      trim: true,
      minlength: 3,
      maxlength: 24,
      unique: true,
      sparse: true,
    },

    profilePhotoUrl: {
      type: String,
      default: "",
      trim: true,
    },

    profilePhotoPublicId: {
      type: String,
      default: "",
      trim: true,
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    role: {
      type: String,
      enum: ["manager", "reporter", "repairer"],
      required: true,
    },

    isActive: {
      type: Boolean,
      default: true,
    },

    // Incrementing this value revokes all previously issued JWTs for the user.
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Preferences follow the account across browsers and devices.
    preferences: {
      appearance: {
        type: String,
        enum: ["light", "dark", "system"],
        default: "system",
      },
      defaultWorkspace: {
        type: String,
        enum: [
          "",
          "manager-overview",
          "manager-new-tickets",
          "manager-all-tickets",
          "reporter-overview",
          "reporter-new-ticket",
          "reporter-my-tickets",
          "repairer-overview",
          "repairer-assigned-jobs",
          "repairer-work-history",
        ],
        default: "",
      },
      inbox: {
        defaultView: {
          type: String,
          enum: ["messages", "notifications"],
          default: "notifications",
        },
        notificationCategories: {
          ticketUpdates: { type: Boolean, default: true },
          messages: { type: Boolean, default: true },
          profileUpdates: { type: Boolean, default: true },
          announcements: { type: Boolean, default: true },
          general: { type: Boolean, default: true },
        },
        markMessagesReadOnOpen: {
          type: Boolean,
          default: true,
        },
        markNotificationsReadOnOpen: {
          type: Boolean,
          default: true,
        },
        soundEnabled: {
          type: Boolean,
          default: true,
        },
      },
    },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model("User", userSchema);
