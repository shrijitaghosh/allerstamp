# Food Label Allergen Scanner — Backend

Implements the pipeline:

```
Allergy Profile → Scan Label → Tesseract OCR (retry if low confidence)
→ Normalize Text → Allergen Mapping → Match Profile → Gemini "WHY" → Result
```

## Stack
- Node.js + Express
- MongoDB (Mongoose)
- tesseract.js (OCR, pure JS — no external binary needed)
- Google Gemini API (`gemini-1.5-flash`) for the explanation step
- JWT auth, bcrypt password hashing
- multer for image uploads, sharp for image preprocessing

## Setup

```bash
npm install
cp .env.example .env   # fill in MONGO_URI, JWT_SECRET, GEMINI_API_KEY
npm run seed            # populates the allergen synonym map (Milk, Peanut, Soy, etc.)
npm run dev              # starts on http://localhost:5000
```

Then open **http://localhost:5000** in a browser — the ALLERSTAMP frontend (`public/index.html`) is served directly by Express, no separate frontend server needed.

## Frontend (ALLERSTAMP)

`public/index.html` + `public/app.js` implement the 5-screen flow:
1. **Profile** — tap allergens (pulled live from `GET /api/allergens`), saved via `PUT /api/profile`
2. **Scan** — photograph/upload a label
3. **Read** — uploads to `POST /api/scan`; shows a progress bar, then either the low-confidence retry prompt or the normalized ingredient/allergen mapping
4. **Verdict** — animated stamp (RED/YELLOW/GREEN) + flagged ingredients + Gemini's AI explanation
5. **Compare** — scans a second product and calls `POST /api/scan/compare` against the first

On load, the frontend silently calls `POST /api/auth/guest` to get a throwaway JWT — no login screen, matching the original design. The guest token lives only in memory (`state.token`), so refreshing the page starts a new guest session and a fresh profile. If you want persistent accounts later, swap `boot()` in `app.js` to call `/api/auth/login` instead and store the token in `localStorage`.

## Folder structure

```
config/db.js                 MongoDB connection
models/                      User, AllergenMap, ScanHistory schemas
services/
  ocrService.js               Tesseract OCR + preprocessing + low-confidence retry
  allergenMatchService.js     Synonym matching, direct vs "may contain traces" logic
  geminiService.js            AI-generated WHY explanation (with offline fallback)
utils/
  normalizeText.js            OCR text cleanup (misread fixes, tokenizing)
  seedAllergenMap.js           Seeds MongoDB with allergen synonyms
controllers/                  Route handlers (auth, profile, scan)
routes/                       Express routers
middleware/                   JWT auth guard, multer upload, error handler
server.js                     App entry point
```

## API Reference

### Auth
| Method | Route | Body | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | `{ name, email, password, allergyProfile? }` | Returns user + JWT |
| POST | `/api/auth/login` | `{ email, password }` | Returns user + JWT |
| GET | `/api/auth/me` | — | Requires `Authorization: Bearer <token>` |

### Allergy Profile
| Method | Route | Body | Notes |
|---|---|---|---|
| GET | `/api/allergens` | — | Public. List of supported canonical allergens for building the profile UI |
| GET | `/api/profile` | — | Auth required. Returns `allergyProfile`, `customAllergens`, `severity` |
| PUT | `/api/profile` | `{ allergyProfile: ["Milk","Peanut","Mango"], severity?: {"Milk":"severe"} }` | Auth required. Validates each name against the shared list OR the user's own `customAllergens` |
| POST | `/api/profile/custom-allergen` | `{ name: "Mango", synonyms?: ["amchur","mango pulp"] }` | Auth required. Adds a private allergen for this user only and auto-selects it in their profile |
| DELETE | `/api/profile/custom-allergen/:name` | — | Auth required. Removes the custom allergen and deselects it |

### Scan
| Method | Route | Body | Notes |
|---|---|---|---|
| POST | `/api/scan` | `multipart/form-data`: `image` (file), `productName` (optional) | Auth required. Runs the full pipeline |
| GET | `/api/scan/history` | — | Auth required. List past scans |
| GET | `/api/scan/:id` | — | Auth required. Full scan detail incl. raw/normalized OCR text |
| POST | `/api/scan/compare` | `{ scanIds: ["id1","id2"] }` | Auth required. Compares two past scans, recommends the safer one |

### Example: scan response

```json
{
  "success": true,
  "scanId": "66d2...",
  "productName": "Choco Bar",
  "verdict": "RED",
  "matchedAllergens": [
    { "allergen": "Milk", "matchedIngredient": "whey powder", "status": "MATCH" }
  ],
  "aiExplanation": "Choco Bar directly contains whey powder, which is a form of Milk...",
  "ocrConfidence": 87.4
}
```

### Low-confidence OCR response (422)

```json
{
  "success": false,
  "status": "LOW_CONFIDENCE",
  "message": "Could not read the label clearly. Please retake the photo with better lighting and focus.",
  "ocrConfidence": 41.2,
  "rawOcrText": "..."
}
```

## Design notes

- **Custom allergens**: stored on `User.customAllergens`, never written to the shared `AllergenMap` collection — private to that user only. At scan time, `allergenMatchService.js` merges the user's custom synonyms into the matching index for that request, so a private "Mango → amchur, mango pulp" mapping works exactly like a built-in one, but no other user ever sees it.
- **Retry logic**: `ocrService.js` runs a first pass with standard preprocessing (grayscale, normalize, sharpen). If confidence is below `OCR_LOW_CONFIDENCE_THRESHOLD` (default 60), it retries once with a binarized/thresholded image, which tends to help with glare or low-contrast labels. If still below threshold, the API returns a 422 so the frontend can prompt "retake photo" — matching your diagram's `⚠️ Retry Image` branch.
- **Allergen mapping**: stored in MongoDB rather than hardcoded, so you can add new synonyms (e.g. regional ingredient names) without redeploying. Synonyms are matched longest-first so "peanut oil" doesn't get missed by a shorter partial match.
- **Direct vs. Awareness**: label text is split on phrases like "may contain traces of" — matches before that marker are `MATCH` (RED), matches only after it are `AWARENESS` (YELLOW).
- **Gemini fallback**: if `GEMINI_API_KEY` isn't set or the call fails, a rule-based explanation is generated instead so the endpoint never hard-fails on the AI step.
- **Compare Product**: reuses stored `ScanHistory` documents rather than re-scanning, so it's fast and works even offline for previously scanned products.
