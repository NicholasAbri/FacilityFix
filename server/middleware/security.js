const helmet = require("helmet");
const cors = require("cors");
const { createHash } = require("node:crypto");
const jwt = require("jsonwebtoken");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

// Normalize origins to prevent trailing-slash mismatches.
function normalizeOrigin(url) {
  return url.trim().replace(/\/+$/, "");
}

// Websites allowed to call the FacilityFix API.
const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",

  // Production Vercel frontend
  "https://facilityfix-app.vercel.app",

  // Additional origins supplied through environment variables.
  ...(process.env.CLIENT_URL || "")
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean),
]);

// Allow the Vite development server from a private LAN IPv4 address.
// This lets a phone open the local frontend and call the backend on the same PC
// without hard-coding the developer's changing Wi-Fi address in CORS settings.
function isPrivateLanDevelopmentOrigin(origin) {
  try {
    const url = new URL(origin);

    const port = Number(url.port);

    if (
      url.protocol !== "http:" ||
      !Number.isInteger(port) ||
      port < 5173 ||
      port > 5200
    ) {
      return false;
    }

    const octets = url.hostname.split(".").map(Number);

    if (
      octets.length !== 4 ||
      octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
    ) {
      return false;
    }

    const [first, second] = octets;

    return (
      first === 10 ||
      (first === 172 && second >= 16 && second <= 31) ||
      (first === 192 && second === 168)
    );
  } catch {
    return false;
  }
}

// CORS configuration
const corsMiddleware = cors({
  origin(origin, callback) {
    // Allow requests without an Origin header (Postman, curl, health checks).
    if (!origin) {
      return callback(null, true);
    }

    const normalizedOrigin = normalizeOrigin(origin);

    if (
      allowedOrigins.has(normalizedOrigin) ||
      isPrivateLanDevelopmentOrigin(normalizedOrigin)
    ) {
      return callback(null, true);
    }

    console.error(`CORS rejected origin: ${normalizedOrigin}`);

    return callback(new Error("This website is not allowed to use the API."));
  },

  methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],

  allowedHeaders: ["Content-Type", "Authorization"],

  optionsSuccessStatus: 204,
});

// Security headers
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

// Whole API: 600 requests per 15 minutes per signed-in session.
// Unauthenticated requests remain grouped by IP. This prevents unrelated users
// sharing a school, office or household connection from exhausting one bucket.
function apiRateLimitKey(req) {
  const authorization = req.get("authorization") || "";
  const bearerToken = authorization.toLowerCase().startsWith("bearer ")
    ? authorization.slice(7).trim()
    : "";

  if (bearerToken && process.env.JWT_SECRET) {
    try {
      // Only verified device sessions receive independent rate-limit buckets.
      // Arbitrary/expired tokens fall back to the caller's IP bucket.
      const claims = jwt.verify(bearerToken, process.env.JWT_SECRET);

      if (
        typeof claims.sub === "string" &&
        typeof claims.sid === "string" &&
        claims.sid.length >= 20
      ) {
        const sessionKey = createHash("sha256")
          .update(bearerToken)
          .digest("hex");

        return `session:${sessionKey}`;
      }
    } catch {
      // Invalid, expired or legacy tokens are not authenticated sessions.
    }
  }

  return `ip:${ipKeyGenerator(req.ip)}`;
}

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  keyGenerator: apiRateLimitKey,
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
  apiRateLimitKey,
};
