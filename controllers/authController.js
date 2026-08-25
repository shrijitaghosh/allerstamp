import asyncHandler from "express-async-handler";
import jwt from "jsonwebtoken";
import User from "../models/User.js";

const generateToken = (id) =>
  jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "30d" });

// POST /api/auth/register
export const registerUser = asyncHandler(async (req, res) => {
  const { name, email, password, allergyProfile } = req.body;

  if (!name || !email || !password) {
    res.status(400);
    throw new Error("Name, email, and password are required");
  }

  const userExists = await User.findOne({ email });
  if (userExists) {
    res.status(400);
    throw new Error("User already exists with this email");
  }

  const user = await User.create({
    name,
    email,
    password,
    allergyProfile: allergyProfile || [],
  });

  res.status(201).json({
    ...user.toSafeObject(),
    token: generateToken(user._id),
  });
});

// POST /api/auth/login
export const loginUser = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user || !(await user.matchPassword(password))) {
    res.status(401);
    throw new Error("Invalid email or password");
  }

  res.json({
    ...user.toSafeObject(),
    token: generateToken(user._id),
  });
});

// GET /api/auth/me
export const getMe = asyncHandler(async (req, res) => {
  res.json(req.user);
});

// POST /api/auth/guest
// Creates a throwaway demo user with no email/password needed, so the
// frontend can go straight into the flow without a login screen.
export const createGuestUser = asyncHandler(async (req, res) => {
  const guestId = `guest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const user = await User.create({
    name: "Guest",
    email: `${guestId}@allerstamp.local`,
    password: guestId, // random, never surfaced to the user
    allergyProfile: [],
  });

  res.status(201).json({
    ...user.toSafeObject(),
    token: generateToken(user._id),
  });
});
