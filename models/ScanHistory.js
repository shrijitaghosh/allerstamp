import mongoose from "mongoose";

const matchedAllergenSchema = new mongoose.Schema(
  {
    allergen: String,
    matchedIngredient: String, // raw text found on label, e.g. "whey powder"
    status: { type: String, enum: ["MATCH", "AWARENESS"], required: true },
  },
  { _id: false }
);

const scanHistorySchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    productName: { type: String, default: "Unknown Product" },
    rawOcrText: { type: String, required: true },
    normalizedText: { type: String, required: true },
    ocrConfidence: { type: Number, required: true },

    matchedAllergens: { type: [matchedAllergenSchema], default: [] },
    verdict: {
      type: String,
      enum: ["RED", "YELLOW", "GREEN"],
      required: true,
    },
    aiExplanation: { type: String, default: "" },

    imagePath: { type: String }, // stored path, optional
  },
  { timestamps: true }
);

export default mongoose.model("ScanHistory", scanHistorySchema);
