import Redis from "ioredis";
import type { Logger } from "pino";
import type { Config } from "../config.js";
import { AuthService } from "./auth.js";
import { JobStore } from "./job-store.js";
import { ReportStore } from "./report-store.js";
import { WebhookService } from "./webhook.js";

export interface Services {
  redis: Redis;
  auth: AuthService;
  jobStore: JobStore;
  reportStore: ReportStore;
  webhook: WebhookService;
}

export async function initializeServices(
  config: Config,
  logger: Logger
): Promise<Services> {
  logger.info("Initializing services");

  // Use exact same config format as working test script
  const redis = new Redis({
    host: config.redis.host,
    port: config.redis.port,
    db: config.redis.db,
  });

  // Add event listeners for diagnostics
  redis.on('connect', () => logger.info('Redis: connect event'));
  redis.on('ready', () => logger.info('Redis: ready event'));
  redis.on('error', (err) => logger.error({ err }, 'Redis: error event'));
  redis.on('close', () => logger.warn('Redis: close event'));
  redis.on('reconnecting', () => logger.warn('Redis: reconnecting event'));

  logger.info("Redis client created");

  // Test immediate command to verify speed
  const testStart = Date.now();
  await redis.ping();
  logger.info({ duration: Date.now() - testStart }, "Redis ping test completed");

  const auth = new AuthService(config);
  const jobStore = new JobStore(redis, logger.child({ module: "job-store" }));
  const reportStore = new ReportStore(redis, logger.child({ module: "report-store" }), config);
  const webhook = new WebhookService(logger.child({ module: "webhook" }), config);

  logger.info("Services initialized");

  return {
    redis,
    auth,
    jobStore,
    reportStore,
    webhook,
  };
}

export interface HealthStatus {
  status: "healthy" | "degraded";
  redis: "connected" | "disconnected";
  activeJobs: number;
  uptime: number;
}

export async function getHealthStatus(services: Services, startTime: number): Promise<HealthStatus> {
  let redisStatus: "connected" | "disconnected" = "disconnected";
  let activeJobs = 0;

  try {
    await services.redis.ping();
    redisStatus = "connected";

    const keys = await services.redis.keys("standalone:job:*");
    activeJobs = keys.filter((key) => !key.includes(":result:")).length;
  } catch (error) {
    // Redis is down
  }

  const status = redisStatus === "connected" ? "healthy" : "degraded";
  const uptime = Math.floor((Date.now() - startTime) / 1000);

  return {
    status,
    redis: redisStatus,
    activeJobs,
    uptime,
  };
}

export * from "./auth.js";
export * from "./job-store.js";
export * from "./report-store.js";
export * from "./webhook.js";
