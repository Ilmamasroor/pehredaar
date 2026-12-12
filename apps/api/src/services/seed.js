
import { Stove } from "../models/Stove.js";
import { User } from "../models/User.js";

export async function seed() {
  // Find the existing demo user, regardless of name capitalization.
  let user = await User.findOne({
    name: /^Demo User$/i,
  });

  // Create only if the user does not exist.
  if (!user) {
    user = await User.create({
      name: "Demo User",
      stoveId: "stove-01",
    });
  }

  // Create the stove if missing, otherwise update its configuration.
  await Stove.updateOne(
    { _id: "stove-01" },
    {
      $set: {
        ownerId: user._id,
        offAngle: 0,
        lowAngle: 45,
        maxTempC: 250,
      },
      $setOnInsert: {
        name: "Kitchen stove",
      },
    },
    { upsert: true }
  );

  console.log(
    JSON.stringify({
      msg: "seed ok",
      userId: String(user._id),
      stoveId: "stove-01",
    })
  );
}

export default seed;
