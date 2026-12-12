require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");

async function main() {
  const name = process.env.INITIAL_MANAGER_NAME;
  const email = process.env.INITIAL_MANAGER_EMAIL?.trim().toLowerCase();
  const password = process.env.INITIAL_MANAGER_PASSWORD;

  if (
    !process.env.MONGODB_URI ||
    !name ||
    !email ||
    !password ||
    password.length < 12 ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    throw new Error(
      "Set the manager name, email, and password (at least 12 characters and no more than 72 bytes) in .env.",
    );
  }

  await mongoose.connect(process.env.MONGODB_URI);

  const existing = await User.findOne({ email });

  if (existing) {
    throw new Error(
      "This email already has an account. No manager was created.",
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await User.create({
    name,
    email,
    passwordHash,
    role: "manager",
  });

  console.log("Initial manager account created successfully.");
}

main()
  .catch((error) => {
    console.error("Manager setup failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
