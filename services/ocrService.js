import { createWorker } from "tesseract.js";
import sharp from "sharp";

const LOW_CONFIDENCE_THRESHOLD = Number(process.env.OCR_LOW_CONFIDENCE_THRESHOLD || 60);

/**
 * Preprocess image to improve OCR accuracy:
 * grayscale, normalize contrast, upscale small images, sharpen.
 */
async function preprocessImage(buffer) {
  const metadata = await sharp(buffer).metadata();
  const targetWidth = metadata.width < 1000 ? 1600 : metadata.width;

  return sharp(buffer)
    .resize({ width: targetWidth })
    .grayscale()
    .normalize()
    .sharpen()
    .toBuffer();
}

/**
 * Run OCR on an image buffer. Returns raw text + confidence score.
 */
async function runOcr(buffer) {
  const worker = await createWorker("eng");
  try {
    const {
      data: { text, confidence },
    } = await worker.recognize(buffer);
    return { text: text.trim(), confidence };
  } finally {
    await worker.terminate();
  }
}

/**
 * Main entry point: preprocesses, OCRs, and if confidence is low,
 * retries once with heavier preprocessing before giving up.
 *
 * Returns: { text, confidence, needsRetry, attempts }
 */
export async function extractTextFromImage(buffer) {
  // Attempt 1: standard preprocessing
  const preprocessed = await preprocessImage(buffer);
  let result = await runOcr(preprocessed);
  let attempts = 1;

  if (result.confidence < LOW_CONFIDENCE_THRESHOLD) {
    // Attempt 2: more aggressive preprocessing (higher contrast threshold)
    const heavyPreprocessed = await sharp(buffer)
      .resize({ width: 2000 })
      .grayscale()
      .normalize()
      .threshold(150) // binarize - helps with low-contrast / glare labels
      .toBuffer();

    const retryResult = await runOcr(heavyPreprocessed);
    attempts = 2;

    // Keep whichever attempt had higher confidence
    if (retryResult.confidence > result.confidence) {
      result = retryResult;
    }
  }

  return {
    text: result.text,
    confidence: result.confidence,
    needsRetry: result.confidence < LOW_CONFIDENCE_THRESHOLD,
    attempts,
  };
}

export { LOW_CONFIDENCE_THRESHOLD };
