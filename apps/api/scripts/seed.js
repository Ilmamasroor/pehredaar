
import mongoose from "mongoose";
import { env } from "../src/config/env.js";
import User from "../src/models/User.js";
import Stove from "../src/models/Stove.js";

const CANONICAL_STOVE_ID = "stove-01";

async function seed() {
  let user = await User.findOne({
    name: /^Demo User$/i,
  });

  if (!user) {
    user = await User.create({
      name: "Demo User",
      stoveId: CANONICAL_STOVE_ID,
    });
  }

  if (user.stoveId !== CANONICAL_STOVE_ID) {
    user.stoveId = CANONICAL_STOVE_ID;
    await user.save();
  }

  await Stove.updateOne(
    { _id: CANONICAL_STOVE_ID },
    {
      $setOnInsert: {
        ownerId: user._id,
        name: "Kitchen stove",
        offAngle: 0,
        lowAngle: 45,
        maxTempC: 250,
        online: false,
      },
    },
    { upsert: true }
  );

  const stove = await Stove.findById(CANONICAL_STOVE_ID).lean();

  if (!stove) {
    throw new Error("Canonical stove not found.");
  }

  console.log(
    JSON.stringify({
      msg: "seed ok",
      userId: String(stove.ownerId),
      stoveId: CANONICAL_STOVE_ID,
    })
  );
}

async function main() {
  try {
    if (!env.MONGO_URI) {
      throw new Error("MONGO_URI is missing.");
    }

    await mongoose.connect(env.MONGO_URI);
    console.log("MongoDB connected.");

    await seed();
  } catch (error) {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

main();
