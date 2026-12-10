require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");

const DEVELOPMENT_DATABASE = "facilityfix_local_development";

async function main() {
  const name = process.env.INITIAL_MANAGER_NAME?.trim();
  const email = process.env.INITIAL_MANAGER_EMAIL?.trim().toLowerCase();
  const password = process.env.INITIAL_MANAGER_PASSWORD;

  if (
    !process.env.MONGODB_URI ||
    process.env.MONGODB_DB_NAME?.trim() !== DEVELOPMENT_DATABASE ||
    !name ||
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !password ||
    password.length < 12
  ) {
    throw new Error(
      "This command is restricted to facilityfix_local_development. Confirm MONGODB_URI, MONGODB_DB_NAME, INITIAL_MANAGER_NAME, INITIAL_MANAGER_EMAIL and INITIAL_MANAGER_PASSWORD (at least 12 characters) in server/.env.",
    );
  }

  await mongoose.connect(process.env.MONGODB_URI, {
    dbName: DEVELOPMENT_DATABASE,
  });

  if (mongoose.connection.name !== DEVELOPMENT_DATABASE) {
    throw new Error(
      "Connected to an unexpected database. No Manager account was changed.",
    );
  }

  console.log("Connected to database:", mongoose.connection.name);

  const managers = await User.find({ role: "manager" }).select("+passwordHash");

  if (managers.length !== 1) {
    throw new Error(
      "Expected exactly one Manager in the local development database; found " +
        managers.length +
        ". No account was changed.",
    );
  }

  const manager = managers[0];

  const emailConflict = await User.findOne({
    email,
    _id: { $ne: manager._id },
  });

  if (emailConflict) {
    throw new Error(
      "The requested email is already used by another account. No Manager details were changed.",
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);

  manager.name = name;
  manager.email = email;
  manager.passwordHash = passwordHash;

  await manager.save();

  console.log("Local Manager name, email and password updated successfully.");
}

main()
  .catch((error) => {
    console.error("Manager update failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });
