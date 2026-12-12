
import { Stove } from "../models/Stove.js";
import { User } from "../models/User.js";

const CANONICAL_STOVE_ID = "stove-01";

export async function seed() {
  // Find the existing demo user, regardless of name capitalization.
  let user = await User.findOne({
    name: /^Demo User$/i,
  });

  // Create the user only if one does not exist.
  if (!user) {
    user = await User.create({
      name: "Demo User",
      stoveId: CANONICAL_STOVE_ID,
    });
  }

  // Create the canonical stove only if it does not exist.
  // Existing stove configuration and ownership are preserved.
  await Stove.updateOne(
    { _id: CANONICAL_STOVE_ID },
    {
      $setOnInsert: {
        ownerId: user._id,
        name: "Kitchen stove",
        offAngle: 0,
        lowAngle: 45,
        maxTempC: 250,
      },
    },
    { upsert: true }
  );

  const stove = await Stove.findById(CANONICAL_STOVE_ID).lean();

  console.log(
    JSON.stringify({
      msg: "seed ok",
      userId: String(stove.ownerId),
      stoveId: CANONICAL_STOVE_ID,
    })
  );
}

export default seed;
