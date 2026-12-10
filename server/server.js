const express = require("express");
const mongoose = require("mongoose");

require("dotenv").config();

const {
  corsMiddleware,
  helmetMiddleware,
  loginLimiter,
  registerLimiter,
  apiLimiter,
} = require("./middleware/security");

const requestStatus = require("./middleware/requestStatus");

const app = express();

// Render sits behind a proxy, so this lets the rate limiter see real visitor IPs.
app.set("trust proxy", 1);

app.use(helmetMiddleware);
app.use(corsMiddleware);
app.use(express.json());

// Rate limits (these must come before the routes).
app.use("/api", apiLimiter);
app.use("/api/auth/login", loginLimiter);
app.use("/api/auth/login", requestStatus);
app.use("/api/auth/register", registerLimiter);
app.use("/api/auth/reporter-requests", registerLimiter);
app.use("/api/auth/reporter-request-status", registerLimiter);

app.use("/api/tickets", require("./routes/tickets"));
app.use("/api/auth", require("./routes/auth"));
app.use("/api/profile", require("./routes/profile"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/announcements", require("./routes/announcements"));

// Access requests must be mounted before the general manager router.
app.use("/api/manager/access-requests", require("./routes/accessRequests"));
app.use("/api/manager", require("./routes/manager"));

app.get("/", (req, res) => {
  res.send("FacilityFix API is running!");
});

// Used by Render to check that the server is alive.
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

const PORT = process.env.PORT || 5000;

// MONGODB_DB_NAME optionally overrides the database in MONGODB_URI.
// Use it locally to keep development data separate from production.
const mongoOptions = process.env.MONGODB_DB_NAME?.trim()
  ? { dbName: process.env.MONGODB_DB_NAME.trim() }
  : {};

mongoose
  .connect(process.env.MONGODB_URI, mongoOptions)
  .then(() => {
    console.log(
      "MongoDB connected successfully. Database:",
      mongoose.connection.name,
    );

    app.listen(PORT, () => {
      console.log(`FacilityFix server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  });
