const mongoose = require("mongoose");
const { normalizeName, SINGLE_FACILITY_KEY } = require("../constants/facility");

const { Schema } = mongoose;

const actorField = {
  type: Schema.Types.ObjectId,
  ref: "User",
  default: null,
};

const floorSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    nameKey: {
      type: String,
      default: "",
      select: false,
    },
    sortOrder: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: "Floor order must be a whole number.",
      },
    },
    status: {
      type: String,
      enum: ["active", "archived"],
      default: "active",
      required: true,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    createdBy: actorField,
    updatedBy: actorField,
  },
  { timestamps: true },
);

const spaceTypeSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 80,
    },
    nameKey: {
      type: String,
      default: "",
      select: false,
    },
    source: {
      type: String,
      enum: ["predefined", "custom"],
      required: true,
    },
    status: {
      type: String,
      enum: ["active", "archived"],
      default: "active",
      required: true,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    createdBy: actorField,
    updatedBy: actorField,
  },
  { timestamps: true },
);

const spaceSchema = new Schema(
  {
    floorId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    spaceTypeId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    nameKey: {
      type: String,
      default: "",
      select: false,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    status: {
      type: String,
      enum: ["active", "archived"],
      default: "active",
      required: true,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    createdBy: actorField,
    updatedBy: actorField,
  },
  { timestamps: true },
);

floorSchema.pre("validate", function () {
  this.name = typeof this.name === "string"
    ? this.name.trim().replace(/\s+/g, " ")
    : this.name;
  this.nameKey = normalizeName(this.name);
});

spaceTypeSchema.pre("validate", function () {
  this.name = typeof this.name === "string"
    ? this.name.trim().replace(/\s+/g, " ")
    : this.name;
  this.nameKey = normalizeName(this.name);
});

spaceSchema.pre("validate", function () {
  this.name = typeof this.name === "string"
    ? this.name.trim().replace(/\s+/g, " ")
    : this.name;
  this.nameKey = normalizeName(this.name);
});

const facilitySchema = new Schema(
  {
    singletonKey: {
      type: String,
      required: true,
      default: SINGLE_FACILITY_KEY,
      immutable: true,
      unique: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },
    address: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 250,
    },
    city: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    region: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    country: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 800,
      default: "",
    },
    contactEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: "",
      validate: {
        validator(value) {
          return !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
        },
        message: "Enter a valid facility contact email address.",
      },
    },
    contactPhone: {
      type: String,
      trim: true,
      maxlength: 40,
      default: "",
    },
    logoUrl: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },
    logoPublicId: {
      type: String,
      trim: true,
      default: "",
      maxlength: 300,
    },
    setupStatus: {
      type: String,
      enum: ["draft", "complete"],
      default: "draft",
      required: true,
    },
    setupCompletedAt: {
      type: Date,
      default: null,
    },
    floors: {
      type: [floorSchema],
      default: [],
    },
    spaceTypes: {
      type: [spaceTypeSchema],
      default: [],
    },
    spaces: {
      type: [spaceSchema],
      default: [],
    },
    createdBy: {
      ...actorField,
      required: true,
    },
    updatedBy: actorField,
  },
  { timestamps: true },
);

facilitySchema.pre("validate", function () {
  const activeFloorNames = new Set();
  const activeSpaceTypeNames = new Set();
  const activeSpaceNames = new Set();

  this.floors.forEach((floor, index) => {
    const floorNameKey = normalizeName(floor.name);

    if (floor.status !== "active" || !floorNameKey) return;

    if (activeFloorNames.has(floorNameKey)) {
      this.invalidate(
        "floors." + index + ".name",
        "An active floor with this name already exists.",
      );
    }

    activeFloorNames.add(floorNameKey);
  });

  this.spaceTypes.forEach((spaceType, index) => {
    const spaceTypeNameKey = normalizeName(spaceType.name);

    if (spaceType.status !== "active" || !spaceTypeNameKey) return;

    if (activeSpaceTypeNames.has(spaceTypeNameKey)) {
      this.invalidate(
        "spaceTypes." + index + ".name",
        "An active space type with this name already exists.",
      );
    }

    activeSpaceTypeNames.add(spaceTypeNameKey);
  });

  this.spaces.forEach((space, index) => {
    const floor = this.floors.id(space.floorId);
    const spaceType = this.spaceTypes.id(space.spaceTypeId);

    if (!floor) {
      this.invalidate(
        "spaces." + index + ".floorId",
        "The selected floor does not exist in this facility.",
      );
    }

    if (!spaceType) {
      this.invalidate(
        "spaces." + index + ".spaceTypeId",
        "The selected space type does not exist in this facility.",
      );
    }

    if (space.status !== "active") return;

    if (floor && floor.status !== "active") {
      this.invalidate(
        "spaces." + index + ".floorId",
        "An active space must belong to an active floor.",
      );
    }

    if (spaceType && spaceType.status !== "active") {
      this.invalidate(
        "spaces." + index + ".spaceTypeId",
        "An active space must use an active space type.",
      );
    }

    const spaceNameKey = normalizeName(space.name);

    if (!floor || !spaceNameKey) return;

    const key = floor._id.toString() + ":" + spaceNameKey;

    if (activeSpaceNames.has(key)) {
      this.invalidate(
        "spaces." + index + ".name",
        "An active space with this name already exists on the selected floor.",
      );
    }

    activeSpaceNames.add(key);
  });

  if (this.setupStatus === "complete") {
    const hasActiveFloor = this.floors.some((floor) => floor.status === "active");
    const hasActiveSpace = this.spaces.some((space) => space.status === "active");

    if (!hasActiveFloor) {
      this.invalidate(
        "floors",
        "A facility must have at least one active floor before setup can be completed.",
      );
    }

    if (!hasActiveSpace) {
      this.invalidate(
        "spaces",
        "A facility must have at least one active space before setup can be completed.",
      );
    }

    if (!this.setupCompletedAt) {
      this.invalidate(
        "setupCompletedAt",
        "A completed facility must have a setup completion date.",
      );
    }
  }
});

module.exports = mongoose.model("Facility", facilitySchema);
