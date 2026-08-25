import mongoose from "mongoose";

/**
 * Each document = one canonical allergen with all its known
 * ingredient synonyms/aliases as they appear on food labels.
 *
 * e.g. { canonicalAllergen: "Milk", synonyms: ["whey", "casein", "lactose", "ghee", "curd"] }
 */
const allergenMapSchema = new mongoose.Schema(
  {
    canonicalAllergen: { type: String, required: true, unique: true, trim: true },
    synonyms: {
      type: [String],
      default: [],
      set: (arr) => [...new Set(arr.map((s) => s.trim().toLowerCase()))],
    },
    // "AWARENESS" allergens = cross-contamination / may-contain style warnings
    // vs direct ingredient matches. Used to help classify match severity.
    category: {
      type: String,
      enum: ["direct", "trace"],
      default: "direct",
    },
  },
  { timestamps: true }
);

allergenMapSchema.index({ synonyms: 1 });

export default mongoose.model("AllergenMap", allergenMapSchema);
