import express from "express";
import {
  scanLabel,
  getScanHistory,
  getScanById,
  compareProducts,
} from "../controllers/scanController.js";
import { protect } from "../middleware/authMiddleware.js";
import upload from "../middleware/uploadMiddleware.js";

const router = express.Router();

router.post("/", protect, upload.single("image"), scanLabel);
router.get("/history", protect, getScanHistory);
router.post("/compare", protect, compareProducts);
router.get("/:id", protect, getScanById);

export default router;
