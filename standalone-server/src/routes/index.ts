import { Router } from "express";
import type { Services } from "../services/index.js";
import type { JobQueue } from "../worker/queue.js";
import type { Logger } from "pino";
import { createHealthRouter } from "./health.js";
import { createJobsRouter } from "./jobs.js";

export function createRoutes(
  services: Services,
  queue: JobQueue,
  logger: Logger,
  startTime: number,
): Router {
  const router = Router();

  router.use("/health", createHealthRouter(services, startTime));
  router.use("/api/v1/jobs", createJobsRouter(services, queue, logger));

  return router;
}
