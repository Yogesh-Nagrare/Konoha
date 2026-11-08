import "dotenv/config";
import mongoose from "mongoose";

const dbName = (uri = "") => uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]*)/)?.[1] ?? "";

export async function connectTestDb() {
  const uri = process.env.TEST_MONGODB_URI;
  if (!uri) throw new Error("TEST_MONGODB_URI is not set");
  const name = dbName(uri);
  if (!name) throw new Error("TEST_MONGODB_URI must name a database, e.g. .../reach-studio-test?...");
  if (name === dbName(process.env.MONGODB_URI)) {
    throw new Error("TEST_MONGODB_URI must use a different database than MONGODB_URI");
  }
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 }); // fail in 8 s, not 10 s of buffering
  }
}

export async function disconnectTestDb() {
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}