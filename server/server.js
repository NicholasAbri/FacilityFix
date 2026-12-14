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
app.use("/api/reports", require("./routes/reports"));
app.use("/api/auth", require("./routes/auth"));
app.use("/api/profile", require("./routes/profile"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/messages", require("./routes/messages"));
app.use("/api/announcements", require("./routes/announcements"));
app.use("/api/facility", require("./routes/facility"));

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

// Keep the database name environment-specific. Local development can set
// MONGODB_DB=facilityfix_local_development without changing the connection URI.
// When MONGODB_DB is absent, the driver's existing default is preserved.
const mongoOptions = process.env.MONGODB_DB
  ? { dbName: process.env.MONGODB_DB }
  : {};

mongoose
  .connect(process.env.MONGODB_URI, mongoOptions)
  .then(() => {
    console.log(`MongoDB connected successfully to database: ${mongoose.connection.name}`);

    app.listen(PORT, "0.0.0.0", () => {
      console.log(`FacilityFix server running on port ${PORT} (all network interfaces)`);
    });
  })
  .catch((error) => {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  });
