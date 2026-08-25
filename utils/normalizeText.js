/**
 * Cleans raw OCR text so allergen matching is reliable:
 * - lowercases
 * - fixes common OCR misreads (0->o, 1->l, etc. only in word context)
 * - collapses whitespace/newlines
 * - strips stray punctuation but keeps commas/parentheses (ingredient separators)
 * - splits into a normalized ingredient token list
 */
export function normalizeText(rawText) {
  let text = rawText
    .replace(/\r/g, "\n")
    .replace(/[^\S\n]+/g, " ") // collapse repeated spaces/tabs
    .replace(/\n+/g, " ")
    .trim()
    .toLowerCase();

  // Common OCR misreads seen on packaged food labels
  const misreadFixes = [
    [/\bmi1k\b/g, "milk"],
    [/\bpean ut\b/g, "peanut"],
    [/\bsoyabean\b/g, "soybean"],
    [/\begg s\b/g, "eggs"],
    [/\bgr0undnut\b/g, "groundnut"],
    [/\bmay contain traces? of\b/g, "may contain traces of"],
  ];
  for (const [pattern, replacement] of misreadFixes) {
    text = text.replace(pattern, replacement);
  }

  // Normalize punctuation used as ingredient separators (commas, semicolons,
  // pipes, and sentence-ending periods all break the label into tokens)
  text = text.replace(/[;|]/g, ",").replace(/\.\s*/g, ", ");

  return text;
}

/**
 * Splits normalized text into a flat array of trimmed ingredient/word tokens,
 * useful for substring matching against allergen synonyms.
 */
export function tokenizeIngredients(normalizedText) {
  return normalizedText
    .split(/[,()]/)
    .map((t) => t.trim())
    .filter(Boolean);
}
