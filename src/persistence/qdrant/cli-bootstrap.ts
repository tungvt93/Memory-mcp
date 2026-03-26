import dotenv from "dotenv";
import { ensureCollectionExists } from "./collection.js";

dotenv.config({ override: true });

const result = await ensureCollectionExists();
console.log(
  `${result.created ? "Created" : "Using existing"} Qdrant collection "${
    result.collectionName
  }" (dim=${result.vectorSize})`
);
