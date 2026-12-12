import { Stove } from "../models/Stove.js";
import { User } from "../models/User.js";

export async function seed() {
  await Stove.updateOne(
    { stoveId: "stove-01" },
    { $setOnInsert: { stoveId: "stove-01", name: "Kitchen stove" } },
    { upsert: true }
  );
  await User.updateOne(
    { name: "Demo User" },
    { $setOnInsert: { name: "Demo User", stoveId: "stove-01" } },
    { upsert: true }
  );
  console.log(JSON.stringify({ msg: "seed ok" }));
}

export default seed;