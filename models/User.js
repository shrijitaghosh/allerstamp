import mongoose from "mongoose";
import bcrypt from "bcryptjs";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6 },

    // Allergy profile: canonical allergen names, e.g. ["Milk", "Peanut", "Soy", "Egg"]
    // Can include names from the shared AllergenMap OR from this user's own
    // customAllergens list below.
    allergyProfile: {
      type: [String],
      default: [],
      set: (arr) => [...new Set(arr.map((a) => a.trim()))],
    },

    // User-defined allergens not in the shared catalog, e.g. someone allergic
    // to mango. Private to this user only — never written to AllergenMap.
    customAllergens: {
      type: [
        {
          name: { type: String, required: true, trim: true },
          synonyms: {
            type: [String],
            default: [],
            set: (arr) => [...new Set(arr.map((s) => s.trim().toLowerCase()).filter(Boolean))],
          },
        },
      ],
      default: [],
    },

    // Optional severity per allergen, e.g. { Milk: "severe", Soy: "mild" }
    severity: {
      type: Map,
      of: { type: String, enum: ["mild", "moderate", "severe"], default: "moderate" },
      default: {},
    },
  },
  { timestamps: true }
);

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.matchPassword = function (enteredPassword) {
  return bcrypt.compare(enteredPassword, this.password);
};

userSchema.methods.toSafeObject = function () {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

export default mongoose.model("User", userSchema);
