import express from "express";
import { registerUser, loginUser, getMe, createGuestUser } from "../controllers/authController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/register", registerUser);
router.post("/login", loginUser);
router.post("/guest", createGuestUser);
router.get("/me", protect, getMe);

export default router;
