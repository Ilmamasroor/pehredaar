
import { Stove } from "../models/Stove.js";
import { User } from "../models/User.js";

export async function seed() {
  const user = await User.findOneAndUpdate(
    { name: "Demo User" },
    {
      $setOnInsert: {
        name: "Demo User",
        stoveId: "stove-01",
      },
    },
    { upsert: true, new: true }
  );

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

  console.log(JSON.stringify({ msg: "seed ok" }));
}

export default seed;
