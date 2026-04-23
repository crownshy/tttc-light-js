import express from "express";
import Redis from "ioredis";
import { logger } from "tttc-common/logger";
import { loadConfig } from "./config.js";
import { initializeServices } from "./services/index.js";
import { createRoutes } from "./routes/index.js";
import { Worker } from "./worker/index.js";
import { JobQueue } from "./worker/queue.js";

const mainLogger = logger.child({ module: "main" });

async function main() {
  try {
    mainLogger.info("Starting standalone TTTC API server");

    const config = loadConfig();
    mainLogger.info(
      {
        port: config.port,
        nodeEnv: config.nodeEnv,
        jobConcurrency: config.jobs.concurrency,
      },
      "Configuration loaded",
    );

    // biome-ignore lint/suspicious/noExplicitAny: Pino version mismatch between packages
    const services = await initializeServices(config, logger as any);
    mainLogger.info("Services initialized");

    // CRITICAL: Create a separate Redis client for the queue
    // The queue uses BLPOP which blocks the connection for up to 5 seconds.
    // If we share the same client with JobStore/ReportStore, all GET/HGETALL
    // operations will be queued behind BLPOP, causing 5-10 second delays!
    const queueRedis = new Redis({
      host: config.redis.host,
      port: config.redis.port,
      db: config.redis.db,
    });
    queueRedis.on('error', (err) => logger.error({ err }, 'Queue Redis: error event'));

    // biome-ignore lint/suspicious/noExplicitAny: Pino version mismatch between packages
    const queue = new JobQueue(queueRedis, logger.child({ module: "queue" }) as any);

    const app = express();
    app.use(express.json({ limit: "50mb" }));

    const startTime = Date.now();
    // biome-ignore lint/suspicious/noExplicitAny: Pino version mismatch between packages
    const router = createRoutes(services, queue, logger as any, startTime);
    app.use(router);

    const server = app.listen(config.port, () => {
      mainLogger.info({ port: config.port }, "HTTP server listening");
    });

    // biome-ignore lint/suspicious/noExplicitAny: Pino version mismatch between packages
    const worker = new Worker(queue, services, config, logger as any);

    worker.start().catch((error) => {
      mainLogger.error({ error }, "Worker error");
    });

    mainLogger.info("Standalone server started successfully");

    const shutdown = async (signal: string) => {
      mainLogger.info({ signal }, "Received shutdown signal");

      server.close(() => {
        mainLogger.info("HTTP server closed");
      });

      await worker.stop();

      await services.redis.quit();
      await queueRedis.quit();
      mainLogger.info("Redis connections closed");

      mainLogger.info("Graceful shutdown complete");
      process.exit(0);
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    const errorDetails =
      error instanceof Error
        ? {
            message: error.message,
            name: error.name,
            stack: error.stack,
          }
        : { message: String(error) };

    mainLogger.error({ error: errorDetails }, "Failed to start server");
    process.exit(1);
  }
}

main().catch((error) => {
  mainLogger.error({ error }, "Unhandled error in main");
  process.exit(1);
});
