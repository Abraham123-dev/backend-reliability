import "dotenv/config";
import express from "express";
import { redis } from "./config/redis.js";

const port = Number(process.env.PORT ?? "3000");

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new RangeError("PORT must be an integer between 1 and 65535");
}

const app = express();

app.get("/health", async (_request, response) => {
  try {
    await redis.ping();
    response.status(200).json({ status: "ok", redis: "connected" });
  } catch (error: unknown) {
    console.error("Redis health check failed:", error);
    response.status(503).json({ status: "error", redis: "unavailable" });
  }
});

async function startServer(): Promise<void> {
  await redis.connect();
  await redis.ping();

  const server = app.listen(port, () => {
    console.log(`Server listening on port ${port}`);
  });

  server.once("error", (error: Error) => {
    console.error("HTTP server error:", error);
    redis.disconnect();
    process.exitCode = 1;
  });
}

startServer().catch((error: unknown) => {
  console.error("Server startup failed:", error);
  redis.disconnect();
  process.exitCode = 1;
});
