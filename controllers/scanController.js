import asyncHandler from "express-async-handler";
import fs from "fs/promises";
import { extractTextFromImage, LOW_CONFIDENCE_THRESHOLD } from "../services/ocrService.js";
import { normalizeText } from "../utils/normalizeText.js";
import { matchAgainstUserProfile, detectAllergensInLabel } from "../services/allergenMatchService.js";
import { generateExplanation } from "../services/geminiService.js";
import ScanHistory from "../models/ScanHistory.js";

/**
 * POST /api/scan
 * multipart/form-data with field "image", optional "productName"
 *
 * Implements the full flow:
 * Scan -> Tesseract OCR -> (retry if low confidence) -> Normalize
 * -> Allergen mapping -> Match against profile -> Gemini "WHY" -> Result
 */
export const scanLabel = asyncHandler(async (req, res) => {
  if (!req.file) {
    res.status(400);
    throw new Error("No image file uploaded. Use field name 'image'.");
  }

  const { productName } = req.body;
  const imageBuffer = await fs.readFile(req.file.path);

  // Step 1: OCR (with built-in low-confidence retry)
  const ocrResult = await extractTextFromImage(imageBuffer);

  // If OCR confidence is still too low after retry, ask the client to reshoot
  // rather than returning an unreliable/misleading verdict.
  if (ocrResult.confidence < LOW_CONFIDENCE_THRESHOLD) {
    return res.status(422).json({
      success: false,
      status: "LOW_CONFIDENCE",
      message: "Could not read the label clearly. Please retake the photo with better lighting and focus.",
      ocrConfidence: ocrResult.confidence,
      rawOcrText: ocrResult.text,
    });
  }

  // Step 2: Normalize
  const normalizedText = normalizeText(ocrResult.text);

  // Step 3 + 4: Allergen mapping + match against user's profile
  // (includes their private custom allergens and synonyms, if any)
  const { verdict, matchedAllergens } = await matchAgainstUserProfile(
    normalizedText,
    req.user.allergyProfile,
    req.user.customAllergens
  );

  // Step 5: Gemini AI "WHY" explanation
  const aiExplanation = await generateExplanation({
    verdict,
    matchedAllergens,
    productName,
  });

  // Step 6: Save to scan history (also powers the "Compare Product" feature)
  const scan = await ScanHistory.create({
    user: req.user._id,
    productName: productName || "Unknown Product",
    rawOcrText: ocrResult.text,
    normalizedText,
    ocrConfidence: ocrResult.confidence,
    matchedAllergens,
    verdict,
    aiExplanation,
    imagePath: req.file.path,
  });

  res.status(200).json({
    success: true,
    scanId: scan._id,
    productName: scan.productName,
    verdict, // RED | YELLOW | GREEN
    matchedAllergens,
    aiExplanation,
    ocrConfidence: ocrResult.confidence,
  });
});

/**
 * GET /api/scan/history
 * Returns the logged-in user's past scans, most recent first.
 */
export const getScanHistory = asyncHandler(async (req, res) => {
  const scans = await ScanHistory.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .select("-rawOcrText -normalizedText");
  res.json(scans);
});

/**
 * GET /api/scan/:id
 */
export const getScanById = asyncHandler(async (req, res) => {
  const scan = await ScanHistory.findOne({ _id: req.params.id, user: req.user._id });
  if (!scan) {
    res.status(404);
    throw new Error("Scan not found");
  }
  res.json(scan);
});

/**
 * POST /api/scan/compare
 * Body: { scanIds: ["id1", "id2"] }
 * Compares two previously scanned products side-by-side against the user's profile.
 */
export const compareProducts = asyncHandler(async (req, res) => {
  const { scanIds } = req.body;
  if (!Array.isArray(scanIds) || scanIds.length !== 2) {
    res.status(400);
    throw new Error("Provide exactly two scanIds to compare.");
  }

  const scans = await ScanHistory.find({
    _id: { $in: scanIds },
    user: req.user._id,
  });

  if (scans.length !== 2) {
    res.status(404);
    throw new Error("One or both scans not found.");
  }

  const comparison = scans.map((s) => ({
    scanId: s._id,
    productName: s.productName,
    verdict: s.verdict,
    matchedAllergens: s.matchedAllergens,
  }));

  // Simple recommendation: prefer GREEN over YELLOW over RED
  const rank = { GREEN: 0, YELLOW: 1, RED: 2 };
  const safer = comparison.reduce((best, current) =>
    rank[current.verdict] < rank[best.verdict] ? current : best
  );

  res.json({
    comparison,
    recommendation: `${safer.productName} appears to be the safer choice based on your allergy profile.`,
  });
});
