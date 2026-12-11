const DEFAULT_SPACE_TYPES = Object.freeze([
  "Washroom",
  "Room",
  "Office",
  "Corridor",
  "Store",
  "Reception",
  "Staircase",
  "Kitchen",
]);

const SINGLE_FACILITY_KEY = "primary";

function normalizeName(value) {
  return typeof value === "string"
    ? value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en")
    : "";
}

module.exports = {
  DEFAULT_SPACE_TYPES,
  SINGLE_FACILITY_KEY,
  normalizeName,
};
