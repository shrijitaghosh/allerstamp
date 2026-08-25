import dotenv from "dotenv";
dotenv.config();

import connectDB from "../config/db.js";
import AllergenMap from "../models/AllergenMap.js";
import mongoose from "mongoose";

const allergenSeedData = [
  {
    canonicalAllergen: "Milk",
    category: "direct",
    synonyms: [
      "milk", "whey", "casein", "caseinate", "lactose", "curd", "ghee",
      "butter", "buttermilk", "cream", "cheese", "skimmed milk powder",
      "milk solids", "milk powder", "condensed milk",
    ],
  },
  {
    canonicalAllergen: "Peanut",
    category: "direct",
    synonyms: [
      "peanut", "peanuts", "groundnut", "groundnuts", "peanut oil",
      "peanut butter", "arachis oil", "monkey nut",
    ],
  },
  {
    canonicalAllergen: "Soy",
    category: "direct",
    synonyms: [
      "soy", "soya", "soybean", "soyabean", "soy lecithin", "soya lecithin",
      "textured vegetable protein", "tvp", "hydrolyzed soy protein", "edamame",
    ],
  },
  {
    canonicalAllergen: "Egg",
    category: "direct",
    synonyms: [
      "egg", "eggs", "egg white", "egg yolk", "albumin", "albumen",
      "ovalbumin", "egg powder", "dried egg", "mayonnaise",
    ],
  },
  {
    canonicalAllergen: "Tree Nuts",
    category: "direct",
    synonyms: [
      "almond", "almonds", "cashew", "cashews", "walnut", "walnuts",
      "pistachio", "pistachios", "hazelnut", "hazelnuts", "pecan", "pecans",
      "brazil nut", "macadamia",
    ],
  },
  {
    canonicalAllergen: "Wheat",
    category: "direct",
    synonyms: [
      "wheat", "wheat flour", "maida", "atta", "semolina", "durum",
      "wheat starch", "wheat gluten", "bulgur", "farina",
    ],
  },
  {
    canonicalAllergen: "Gluten",
    category: "direct",
    synonyms: ["gluten", "barley", "rye", "malt", "malt extract", "triticale"],
  },
  {
    canonicalAllergen: "Fish",
    category: "direct",
    synonyms: ["fish", "fish oil", "anchovy", "anchovies", "cod", "tuna", "salmon", "fish sauce"],
  },
  {
    canonicalAllergen: "Shellfish",
    category: "direct",
    synonyms: ["shellfish", "shrimp", "prawn", "prawns", "crab", "lobster", "crustacean"],
  },
  {
    canonicalAllergen: "Sesame",
    category: "direct",
    synonyms: ["sesame", "sesame seed", "sesame oil", "tahini", "til", "gingelly oil"],
  },
  {
    canonicalAllergen: "Mustard",
    category: "direct",
    synonyms: ["mustard", "mustard seed", "mustard oil", "mustard powder"],
  },
  {
    canonicalAllergen: "Sulphites",
    category: "direct",
    synonyms: ["sulphite", "sulfite", "sulphur dioxide", "sulfur dioxide", "e220", "e221", "e223"],
  },
];

const seed = async () => {
  await connectDB();

  for (const entry of allergenSeedData) {
    await AllergenMap.findOneAndUpdate(
      { canonicalAllergen: entry.canonicalAllergen },
      entry,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    console.log(`Seeded: ${entry.canonicalAllergen}`);
  }

  console.log("Allergen map seeding complete.");
  await mongoose.connection.close();
  process.exit(0);
};

seed().catch((err) => {
  console.error("Seeding failed:", err);
  process.exit(1);
});
