const express = require("express");
const mongoose = require("mongoose");

const ReporterAuthorization = require("../models/ReporterAuthorization");
const RepairerAuthorization = require("../models/RepairerAuthorization");
const User = require("../models/User");

const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

router.use(requireAuth, requireRole("manager"));

function validNameAndEmail(name, email) {
  return (
    typeof name === "string" &&
    name.trim().length > 0 &&
    name.trim().length <= 100 &&
    typeof email === "string" &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

// ========================================
// REPORTER MANAGEMENT
// ========================================

// View authorized reporters
router.get("/reporters", async (req, res) => {
  try {
    const reporters = await ReporterAuthorization.find()
      .select("name email isActive registeredUser createdAt")
      .sort({ createdAt: -1 });

    return res.json(
      reporters.map((reporter) => ({
        id: reporter._id.toString(),
        name: reporter.name,
        email: reporter.email,
        isActive: reporter.isActive,
        registered: Boolean(reporter.registeredUser),
        createdAt: reporter.createdAt,
      })),
    );
  } catch (error) {
    console.error("Fetching reporters failed:", error.message);

    return res.status(500).json({
      message: "Unable to retrieve reporter authorizations.",
    });
  }
});

// Authorize or reactivate a reporter
router.post("/reporters", async (req, res) => {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";

    const email =
      typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!validNameAndEmail(name, email)) {
      return res.status(400).json({
        message: "A valid name and email are required.",
      });
    }

    const repairerRecord = await RepairerAuthorization.findOne({ email });

    if (repairerRecord) {
      return res.status(409).json({
        message: "This email already has a repairer authorization.",
      });
    }

    const existing = await ReporterAuthorization.findOne({ email });

    if (existing) {
      existing.name = name;
      existing.isActive = true;
      existing.authorizedBy = req.user._id;

      await existing.save();

      if (existing.registeredUser) {
        await User.findByIdAndUpdate(existing.registeredUser, {
          name,
        });
      }

      return res.json({
        message: "Reporter authorization updated.",
        reporter: {
          id: existing._id.toString(),
          name: existing.name,
          email: existing.email,
          isActive: existing.isActive,
          registered: Boolean(existing.registeredUser),
        },
      });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        message: "An account already exists with this email.",
      });
    }

    const reporter = await ReporterAuthorization.create({
      name,
      email,
      authorizedBy: req.user._id,
    });

    return res.status(201).json({
      message: "Reporter authorized successfully.",
      reporter: {
        id: reporter._id.toString(),
        name: reporter.name,
        email: reporter.email,
        isActive: reporter.isActive,
        registered: false,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "This email already has an authorization record.",
      });
    }

    console.error("Authorizing reporter failed:", error.message);

    return res.status(500).json({
      message: "Unable to authorize reporter.",
    });
  }
});

// Revoke reporter access
router.patch("/reporters/:id/revoke", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid reporter authorization ID.",
      });
    }

    const reporter = await ReporterAuthorization.findById(req.params.id);

    if (!reporter) {
      return res.status(404).json({
        message: "Reporter authorization not found.",
      });
    }

    reporter.isActive = false;
    await reporter.save();

    return res.json({
      message: "Reporter authorization revoked.",
    });
  } catch (error) {
    console.error("Revoking reporter failed:", error.message);

    return res.status(500).json({
      message: "Unable to revoke reporter authorization.",
    });
  }
});

// ========================================
// REPAIRER MANAGEMENT
// ========================================

// View authorized repairers
router.get("/repairers", async (req, res) => {
  try {
    const repairers = await RepairerAuthorization.find()
      .select("name email isActive registeredUser createdAt")
      .sort({ createdAt: -1 });

    return res.json(
      repairers.map((repairer) => ({
        id: repairer._id.toString(),
        name: repairer.name,
        email: repairer.email,
        isActive: repairer.isActive,
        registered: Boolean(repairer.registeredUser),
        registeredUser: repairer.registeredUser
          ? repairer.registeredUser.toString()
          : null,
        createdAt: repairer.createdAt,
      })),
    );
  } catch (error) {
    console.error("Fetching repairers failed:", error.message);

    return res.status(500).json({
      message: "Unable to retrieve repairer authorizations.",
    });
  }
});

// Authorize, update, or reactivate a repairer
router.post("/repairers", async (req, res) => {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";

    const email =
      typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";

    if (!validNameAndEmail(name, email)) {
      return res.status(400).json({
        message: "A valid repairer name and email are required.",
      });
    }

    // An email cannot have both reporter and repairer authorizations.
    const reporterRecord = await ReporterAuthorization.findOne({ email });

    if (reporterRecord) {
      return res.status(409).json({
        message: "This email already has a reporter authorization.",
      });
    }

    const existing = await RepairerAuthorization.findOne({ email });

    if (existing) {
      existing.name = name;
      existing.isActive = true;
      existing.authorizedBy = req.user._id;

      await existing.save();

      // Keep an already-registered repairer's public name synchronized.
      if (existing.registeredUser) {
        await User.findByIdAndUpdate(existing.registeredUser, {
          name,
        });
      }

      return res.json({
        message: "Repairer authorization updated successfully.",
        repairer: {
          id: existing._id.toString(),
          name: existing.name,
          email: existing.email,
          isActive: existing.isActive,
          registered: Boolean(existing.registeredUser),
          registeredUser: existing.registeredUser
            ? existing.registeredUser.toString()
            : null,
        },
      });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        message: "An account already exists with this email.",
      });
    }

    const repairer = await RepairerAuthorization.create({
      name,
      email,
      authorizedBy: req.user._id,
    });

    return res.status(201).json({
      message: "Repairer authorized successfully.",
      repairer: {
        id: repairer._id.toString(),
        name: repairer.name,
        email: repairer.email,
        isActive: repairer.isActive,
        registered: false,
        registeredUser: null,
      },
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        message: "This email already has an authorization record.",
      });
    }

    console.error("Authorizing repairer failed:", error.message);

    return res.status(500).json({
      message: "Unable to authorize repairer.",
    });
  }
});

// Revoke repairer access
router.patch("/repairers/:id/revoke", async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        message: "Invalid repairer authorization ID.",
      });
    }

    const repairer = await RepairerAuthorization.findById(req.params.id);

    if (!repairer) {
      return res.status(404).json({
        message: "Repairer authorization not found.",
      });
    }

    repairer.isActive = false;
    await repairer.save();

    return res.json({
      message: "Repairer authorization revoked.",
    });
  } catch (error) {
    console.error("Revoking repairer failed:", error.message);

    return res.status(500).json({
      message: "Unable to revoke repairer authorization.",
    });
  }
});

module.exports = router;
