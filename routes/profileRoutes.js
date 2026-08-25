import express from "express";
import {
  getProfile,
  updateProfile,
  listSupportedAllergens,
  addCustomAllergen,
  removeCustomAllergen,
} from "../controllers/profileController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/profile", protect, getProfile);
router.put("/profile", protect, updateProfile);
router.get("/allergens", listSupportedAllergens);
router.post("/profile/custom-allergen", protect, addCustomAllergen);
router.delete("/profile/custom-allergen/:name", protect, removeCustomAllergen);

export default router;
