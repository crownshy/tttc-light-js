import Redis from "ioredis";
import type { Logger } from "pino";
import type { Config } from "../config.js";
import type { Services } from "../services/index.js";
import { JobQueue } from "./queue.js";
import { JobProcessor } from "./processor.js";
import { CacheServicesLive } from "pipeline-worker";

export class Worker {
  private processor: JobProcessor;
  private running = false;
  private activeJobs = 0;
  private maxConcurrency: number;
  private blockingClients: Redis[] = [];

  constructor(
    private queue: JobQueue,
    private services: Services,
    private config: Config,
    private logger: Logger,
  ) {
    this.maxConcurrency = config.jobs.concurrency;

    const cacheServices = CacheServicesLive(process.env);
    this.processor = new JobProcessor(
      services.jobStore,
      services.reportStore,
      services.webhook,
      logger.child({ module: "processor" }),
      cacheServices,
    );
  }

  async start(): Promise<void> {
    this.running = true;
    this.logger.info(
      { maxConcurrency: this.maxConcurrency },
      "Worker started",
    );

    const workerPromises: Promise<void>[] = [];
    for (let i = 0; i < this.maxConcurrency; i++) {
      workerPromises.push(this.workerLoop(i));
    }

    await Promise.all(workerPromises);
  }

  private async workerLoop(workerId: number): Promise<void> {
    const workerLogger = this.logger.child({ workerId });

    // Create a dedicated Redis client for this worker's BLPOP operations
    // This prevents multiple workers from blocking each other
    const blockingClient = new Redis({
      host: this.config.redis.host,
      port: this.config.redis.port,
      db: this.config.redis.db,
    });
    this.blockingClients.push(blockingClient);

    // Create a worker-specific queue instance with its own blocking client
    const workerQueue = new JobQueue(
      blockingClient,
      this.logger.child({ module: `queue-worker-${workerId}` })
    );
    workerQueue.setBlockingClient(blockingClient);

    workerLogger.info("Worker loop started");

    while (this.running) {
      try {
        const jobId = await workerQueue.dequeue(5);

        if (!jobId) {
          continue;
        }

        this.activeJobs++;
        workerLogger.info({ jobId, activeJobs: this.activeJobs }, "Processing job");

        try {
          await this.processor.processJob(jobId);
        } catch (error) {
          workerLogger.error({ error, jobId }, "Job processing failed");
        } finally {
          this.activeJobs--;
        }
      } catch (error) {
        workerLogger.error({ error }, "Error in worker loop");
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    workerLogger.info("Worker loop stopped");
  }

  async stop(): Promise<void> {
    this.logger.info({ activeJobs: this.activeJobs }, "Stopping worker");
    this.running = false;

    const shutdownTimeout = 30000;
    const startTime = Date.now();

    while (this.activeJobs > 0) {
      const elapsed = Date.now() - startTime;
      if (elapsed > shutdownTimeout) {
        this.logger.warn(
          { activeJobs: this.activeJobs },
          "Shutdown timeout reached, exiting with active jobs",
        );
        break;
      }

      this.logger.info(
        { activeJobs: this.activeJobs, elapsed },
        "Waiting for active jobs to complete",
      );
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    // Close all blocking Redis clients
    for (const client of this.blockingClients) {
      await client.quit();
    }
    this.blockingClients = [];

    this.logger.info("Worker stopped");
  }

  getActiveJobCount(): number {
    return this.activeJobs;
  }
}
