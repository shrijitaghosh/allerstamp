import asyncHandler from "express-async-handler";
import User from "../models/User.js";
import AllergenMap from "../models/AllergenMap.js";

// GET /api/profile
export const getProfile = asyncHandler(async (req, res) => {
  res.json({
    allergyProfile: req.user.allergyProfile,
    customAllergens: req.user.customAllergens,
    severity: req.user.severity,
  });
});

// PUT /api/profile
// Body: { allergyProfile: ["Milk", "Peanut", "Mango"], severity: { Milk: "severe" } }
// allergyProfile entries can be shared AllergenMap names OR this user's own customAllergens names.
export const updateProfile = asyncHandler(async (req, res) => {
  const { allergyProfile, severity } = req.body;

  if (allergyProfile) {
    const knownAllergens = (await AllergenMap.find({}).select("canonicalAllergen")).map(
      (a) => a.canonicalAllergen.toLowerCase()
    );
    const customNames = req.user.customAllergens.map((c) => c.name.toLowerCase());
    const recognized = new Set([...knownAllergens, ...customNames]);

    const invalid = allergyProfile.filter((a) => !recognized.has(a.toLowerCase()));
    if (invalid.length > 0) {
      res.status(400);
      throw new Error(
        `Unrecognized allergen(s): ${invalid.join(", ")}. Use GET /api/allergens for the supported list, or add a custom allergen first via POST /api/profile/custom-allergen.`
      );
    }
    req.user.allergyProfile = allergyProfile;
  }

  if (severity) {
    req.user.severity = severity;
  }

  await req.user.save();
  res.json({
    allergyProfile: req.user.allergyProfile,
    customAllergens: req.user.customAllergens,
    severity: req.user.severity,
  });
});

// GET /api/allergens  (list of supported canonical allergens, for building the profile UI)
export const listSupportedAllergens = asyncHandler(async (req, res) => {
  const allergens = await AllergenMap.find({}).select("canonicalAllergen -_id");
  res.json(allergens.map((a) => a.canonicalAllergen));
});

// POST /api/profile/custom-allergen
// Body: { name: "Mango", synonyms: ["amchur", "mango pulp"] }
// Adds a private custom allergen for this user and automatically selects it
// in their allergyProfile. Synonyms are optional.
export const addCustomAllergen = asyncHandler(async (req, res) => {
  const { name, synonyms } = req.body;

  if (!name || !name.trim()) {
    res.status(400);
    throw new Error("Custom allergen name is required.");
  }
  const trimmedName = name.trim();

  // Prevent duplicates against both the shared catalog and their existing custom list
  const knownAllergens = (await AllergenMap.find({}).select("canonicalAllergen")).map(
    (a) => a.canonicalAllergen.toLowerCase()
  );
  if (knownAllergens.includes(trimmedName.toLowerCase())) {
    res.status(400);
    throw new Error(`"${trimmedName}" is already in the standard allergen list — just select it directly.`);
  }
  const alreadyExists = req.user.customAllergens.some(
    (c) => c.name.toLowerCase() === trimmedName.toLowerCase()
  );
  if (alreadyExists) {
    res.status(400);
    throw new Error(`You already added "${trimmedName}" as a custom allergen.`);
  }

  req.user.customAllergens.push({
    name: trimmedName,
    synonyms: Array.isArray(synonyms) ? synonyms : [],
  });

  // Auto-select it in their active profile
  if (!req.user.allergyProfile.includes(trimmedName)) {
    req.user.allergyProfile.push(trimmedName);
  }

  await req.user.save();
  res.status(201).json({
    allergyProfile: req.user.allergyProfile,
    customAllergens: req.user.customAllergens,
  });
});

// DELETE /api/profile/custom-allergen/:name
export const removeCustomAllergen = asyncHandler(async (req, res) => {
  const { name } = req.params;

  req.user.customAllergens = req.user.customAllergens.filter(
    (c) => c.name.toLowerCase() !== name.toLowerCase()
  );
  req.user.allergyProfile = req.user.allergyProfile.filter(
    (a) => a.toLowerCase() !== name.toLowerCase()
  );

  await req.user.save();
  res.json({
    allergyProfile: req.user.allergyProfile,
    customAllergens: req.user.customAllergens,
  });
});
