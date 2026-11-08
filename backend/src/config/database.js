import mongoose from "mongoose";
import env from "./env.js";

export async function connectDatabase() {
  mongoose.set("strictQuery", true);
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10000, // fail fast if Atlas is unreachable
  });
  console.log("MongoDB connected:", mongoose.connection.name);
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}