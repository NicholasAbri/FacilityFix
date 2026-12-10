const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");

// Websites allowed to call this API.
// Set CLIENT_URL on Render to your Vercel address.
// Several addresses can be separated by commas.
const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  ...(process.env.CLIENT_URL || "")
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter(Boolean),
];

const corsMiddleware = cors({
  origin(origin, callback) {
    // Allow tools without an origin (Postman, curl, server health checks).
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error("This website is not allowed to use the API."));
  },
  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
});

const helmetMiddleware = helmet();

function limiterMessage(text) {
  return { message: text };
}

// Login: 10 failed attempts per 15 minutes per IP address.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: limiterMessage(
    "Too many login attempts. Please wait 15 minutes and try again.",
  ),
});

// Registration: 10 attempts per hour per IP address.
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: limiterMessage(
    "Too many registration attempts. Please try again later.",
  ),
});

// Whole API: 300 requests per 15 minutes per IP address.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: limiterMessage("Too many requests. Please slow down."),
});

module.exports = {
  corsMiddleware,
  helmetMiddleware,
  loginLimiter,
  registerLimiter,
  apiLimiter,
};
