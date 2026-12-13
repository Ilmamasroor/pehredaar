import User from "../models/User.js";
import Stove from "../models/Stove.js";

const CANONICAL_STOVE_ID = "stove-01";

export async function seed() {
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
    throw new Error("Canonical stove could not be created or found.");
  }

  console.log(
    JSON.stringify({
      msg: "seed ok",
      userId: String(stove.ownerId),
      stoveId: CANONICAL_STOVE_ID,
    })
  );
}
