const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, ".env"), quiet: true });
const mongoose = require("mongoose");
const { createApp } = require("./app");

async function start() {
  try {
    const port = Number(process.env.PORT || 3001);
    const ttl = Number(process.env.ACCESS_TOKEN_TTL || 3600);
    if (!process.env.MONGODB_URI || !process.env.JWT_SECRET
      || process.env.JWT_SECRET.length < 32
      || !Number.isInteger(port) || port < 1 || port > 65535
      || !Number.isInteger(ttl) || ttl < 1) {
      throw new Error("Invalid configuration");
    }
    await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    const origins = (process.env.CORS_ORIGINS || "").split(",").map((origin) => origin.trim()).filter(Boolean);
    const host = process.env.HOST || "127.0.0.1";
    const app = createApp(origins, async () => {
      await mongoose.connection.db.admin().ping();
    });
    const server = app.listen(port, host, () => {
      console.info(`Backend: http://localhost:${port} (MongoDB connected)`);
    });
    server.on("error", async () => {
      console.error("Không mở được cổng backend.");
      await mongoose.disconnect();
      process.exitCode = 1;
    });
    const stop = () => {
      server.close(async () => {
        await mongoose.disconnect();
        process.exitCode = 0;
      });
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  } catch {
    console.error("Không khởi động được backend. Kiểm tra backend/.env và MongoDB local.");
    await mongoose.disconnect();
    process.exitCode = 1;
  }
}

start();
