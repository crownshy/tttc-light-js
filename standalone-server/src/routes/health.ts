import { Router } from "express";
import type { Services } from "../services/index.js";
import { getHealthStatus } from "../services/index.js";

export function createHealthRouter(services: Services, startTime: number): Router {
  const router = Router();

  router.get("/", async (req, res) => {
    try {
      const health = await getHealthStatus(services, startTime);
      const statusCode = health.status === "healthy" ? 200 : 503;
      res.status(statusCode).json(health);
    } catch (error) {
      res.status(503).json({
        status: "degraded",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  });

  return router;
}
