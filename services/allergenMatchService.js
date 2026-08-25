import AllergenMap from "../models/AllergenMap.js";
import { tokenizeIngredients } from "../utils/normalizeText.js";

/**
 * Splits normalized label text into the "direct ingredients" section
 * and the "may contain traces of / awareness" section, since food
 * labels often separate these explicitly.
 */
function splitLabelSections(normalizedText) {
  const traceMarkers = [
    "may contain traces of",
    "may contain",
    "produced in a facility that also processes",
    "packed in a facility that handles",
  ];

  let directSection = normalizedText;
  let traceSection = "";

  for (const marker of traceMarkers) {
    const idx = normalizedText.indexOf(marker);
    if (idx !== -1) {
      directSection = normalizedText.slice(0, idx);
      traceSection = normalizedText.slice(idx + marker.length);
      break;
    }
  }

  return { directSection, traceSection };
}

/**
 * Loads the full allergen synonym map from MongoDB and merges in any
 * user-specific custom allergens (private, not written to the shared
 * AllergenMap collection). Builds an in-memory lookup:
 * synonym -> canonicalAllergen
 */
async function buildSynonymIndex(customAllergens = []) {
  const allergenDocs = await AllergenMap.find({});
  const index = [];
  for (const doc of allergenDocs) {
    for (const synonym of doc.synonyms) {
      index.push({ synonym, canonicalAllergen: doc.canonicalAllergen });
    }
    // also match the canonical name itself, e.g. "milk" appearing directly
    index.push({ synonym: doc.canonicalAllergen.toLowerCase(), canonicalAllergen: doc.canonicalAllergen });
  }

  // Merge in this user's private custom allergens + their synonyms
  for (const custom of customAllergens) {
    index.push({ synonym: custom.name.trim().toLowerCase(), canonicalAllergen: custom.name });
    for (const synonym of custom.synonyms || []) {
      index.push({ synonym: synonym.trim().toLowerCase(), canonicalAllergen: custom.name });
    }
  }

  // Sort longest-synonym-first so "peanut oil" matches before "peanut"
  index.sort((a, b) => b.synonym.length - a.synonym.length);
  return index;
}

/**
 * Finds all allergen matches (direct + trace) in the label text
 * against the full synonym map — independent of any specific user,
 * unless customAllergens are passed in for that user's private terms.
 * Useful for the "Compare Product" feature.
 */
export async function detectAllergensInLabel(normalizedText, customAllergens = []) {
  const synonymIndex = await buildSynonymIndex(customAllergens);
  const { directSection, traceSection } = splitLabelSections(normalizedText);

  const directTokens = tokenizeIngredients(directSection);
  const traceTokens = tokenizeIngredients(traceSection);

  const foundDirect = matchTokensAgainstIndex(directTokens, synonymIndex);
  const foundTrace = matchTokensAgainstIndex(traceTokens, synonymIndex);

  return { foundDirect, foundTrace };
}

function matchTokensAgainstIndex(tokens, synonymIndex) {
  const matches = [];
  const seen = new Set();

  for (const token of tokens) {
    // Track which canonical allergens have already matched THIS token via a
    // longer synonym, so a shorter synonym of the same allergen doesn't add
    // a duplicate — but matches for OTHER allergens in the same token
    // (e.g. "egg and sesame" containing both Egg and Sesame) are still found.
    const matchedAllergensInToken = new Set();

    for (const { synonym, canonicalAllergen } of synonymIndex) {
      if (matchedAllergensInToken.has(canonicalAllergen)) continue;
      if (token.includes(synonym)) {
        matchedAllergensInToken.add(canonicalAllergen);
        const key = `${canonicalAllergen}:${token}`;
        if (!seen.has(key)) {
          seen.add(key);
          matches.push({ canonicalAllergen, matchedIngredient: token });
        }
        // Don't break: the synonym list is longest-first per allergen, so this
        // guards against a shorter synonym of the SAME allergen re-matching,
        // while still letting other allergens in this token be found.
      }
    }
  }
  return matches;
}

/**
 * Main matching function: given normalized label text and a user's
 * allergy profile (array of canonical allergen names), returns the
 * verdict and matched allergen details.
 *
 * Verdict logic:
 *  - RED (MATCH): a direct ingredient matches an allergy the user has
 *  - YELLOW (AWARENESS): only a "may contain traces of" match, no direct hit
 *  - GREEN (NO MATCH): nothing in the user's profile appears at all
 */
export async function matchAgainstUserProfile(normalizedText, userAllergyProfile = [], customAllergens = []) {
  const profileSet = new Set(userAllergyProfile.map((a) => a.toLowerCase()));
  const { foundDirect, foundTrace } = await detectAllergensInLabel(normalizedText, customAllergens);

  const directMatches = foundDirect.filter((m) => profileSet.has(m.canonicalAllergen.toLowerCase()));
  const traceMatches = foundTrace.filter((m) => profileSet.has(m.canonicalAllergen.toLowerCase()));

  let verdict = "GREEN";
  if (directMatches.length > 0) {
    verdict = "RED";
  } else if (traceMatches.length > 0) {
    verdict = "YELLOW";
  }

  const matchedAllergens = [
    ...directMatches.map((m) => ({
      allergen: m.canonicalAllergen,
      matchedIngredient: m.matchedIngredient,
      status: "MATCH",
    })),
    ...traceMatches.map((m) => ({
      allergen: m.canonicalAllergen,
      matchedIngredient: m.matchedIngredient,
      status: "AWARENESS",
    })),
  ];

  return { verdict, matchedAllergens, allDetectedAllergens: [...foundDirect, ...foundTrace] };
}
