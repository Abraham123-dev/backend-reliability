import { Router } from "express";
import { redis } from "../config/redis.js";

const routes = Router();

routes.get("/health", async (_request, response) => {
  try {
    await redis.ping();
    response.status(200).json({ status: "ok", redis: "connected" });
  } catch (error: unknown) {
    console.error("Redis health check failed:", error);
    response.status(503).json({ status: "error", redis: "unavailable" });
  }
});

export default routes;