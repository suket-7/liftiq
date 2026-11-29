import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { config } from "./config";

/**
 * Connects to MongoDB. If MONGODB_URI is empty, starts a local MongoDB
 * (downloaded automatically on first run) that stores data in server/.data,
 * so data survives restarts without installing anything.
 */
export async function connectDb() {
  let uri = config.mongoUri;

  if (!uri) {
    const { MongoMemoryServer } = await import("mongodb-memory-server");
    const dbPath = path.resolve(".data/db");
    fs.mkdirSync(dbPath, { recursive: true });
    console.log("[db] No MONGODB_URI - starting local database (first run downloads MongoDB, ~1 min)...");
    const server = await MongoMemoryServer.create({
      instance: { dbPath, storageEngine: "wiredTiger", port: 27077 },
    });
    uri = server.getUri("liftiq");
    const stop = async () => {
      await mongoose.disconnect();
      await server.stop({ doCleanup: false });
      process.exit(0);
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  }

  await mongoose.connect(uri);
  console.log(`[db] Connected${config.mongoUri ? "" : " (local, data in server/.data)"}`);
}
