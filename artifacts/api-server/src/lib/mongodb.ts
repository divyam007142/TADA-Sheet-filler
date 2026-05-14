import mongoose from "mongoose";
import { logger } from "./logger.js";

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  logger.warn("MONGODB_URI not set — add it to secrets to enable MongoDB storage");
}

let connected = false;

export function isMongoConnected(): boolean {
  return connected && mongoose.connection.readyState === 1;
}

export async function connectMongoDB(): Promise<void> {
  if (!MONGODB_URI) return;
  try {
    // Disable command buffering — fail fast when not connected
    mongoose.set("bufferCommands", false);
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 8000,
    });
    connected = true;
    logger.info("Connected to MongoDB Atlas");
  } catch (err) {
    logger.error({ err }, "Failed to connect to MongoDB Atlas");
    throw err;
  }
}

export { mongoose };
