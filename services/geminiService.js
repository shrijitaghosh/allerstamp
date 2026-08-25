import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

/**
 * Generates a short, plain-language "WHY" explanation for the scan result,
 * tailored to the verdict (RED/YELLOW/GREEN) and matched allergens.
 */
export async function generateExplanation({ verdict, matchedAllergens, productName }) {
  // Fallback if no API key is configured, so the endpoint still works in dev
  if (!process.env.GEMINI_API_KEY) {
    return fallbackExplanation({ verdict, matchedAllergens, productName });
  }

  try {
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const allergenList = matchedAllergens
      .map((m) => `${m.allergen} (found as "${m.matchedIngredient}", ${m.status})`)
      .join(", ");

    const prompt = `You are a food-safety assistant helping someone with food allergies understand a scan result.

Product: ${productName || "this product"}
Verdict: ${verdict}
Matched allergens: ${allergenList || "none"}

Write a short (2-3 sentence) plain-language explanation of WHY this product got this verdict, suitable for display on a mobile results screen. Be direct and reassuring where appropriate, but clear about risk when there is one. Do not use markdown formatting.`;

    const result = await model.generateContent(prompt);
    const text = result.response.text().trim();
    return text || fallbackExplanation({ verdict, matchedAllergens, productName });
  } catch (err) {
    console.error("Gemini generation failed, using fallback:", err.message);
    return fallbackExplanation({ verdict, matchedAllergens, productName });
  }
}

function fallbackExplanation({ verdict, matchedAllergens, productName }) {
  const name = productName || "This product";
  if (verdict === "RED") {
    const names = matchedAllergens
      .filter((m) => m.status === "MATCH")
      .map((m) => `${m.allergen} (as "${m.matchedIngredient}")`)
      .join(", ");
    return `${name} directly contains an ingredient linked to your allergy profile: ${names}. We recommend avoiding this product.`;
  }
  if (verdict === "YELLOW") {
    const names = matchedAllergens
      .filter((m) => m.status === "AWARENESS")
      .map((m) => m.allergen)
      .join(", ");
    return `${name} does not list ${names} as a direct ingredient, but the label warns it may contain traces due to shared manufacturing equipment. Exercise caution if you have a severe allergy.`;
  }
  return `${name} does not appear to contain any ingredients matching your allergy profile, based on the scanned label.`;
}
