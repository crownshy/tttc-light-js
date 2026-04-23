import type Redis from "ioredis";
import type { Logger } from "pino";

const QUEUE_KEY = "standalone:job:queue";

export class JobQueue {
  private blockingClient?: Redis; // Optional blocking client for dequeue operations

  constructor(
    private redis: Redis,
    private logger: Logger,
  ) {}

  /**
   * Set a dedicated blocking client for dequeue operations.
   * This prevents BLPOP from blocking other Redis operations.
   */
  setBlockingClient(client: Redis): void {
    this.blockingClient = client;
  }

  async enqueue(jobId: string): Promise<void> {
    await this.redis.rpush(QUEUE_KEY, jobId);
    this.logger.info({ jobId }, "Job enqueued");
  }

  async dequeue(timeoutSeconds = 5): Promise<string | null> {
    // Use blocking client if available, otherwise fall back to main client
    const client = this.blockingClient || this.redis;
    const result = await client.blpop(QUEUE_KEY, timeoutSeconds);

    if (!result) {
      return null;
    }

    const [, jobId] = result;
    this.logger.info({ jobId }, "Job dequeued");
    return jobId;
  }

  async length(): Promise<number> {
    return await this.redis.llen(QUEUE_KEY);
  }

  async clear(): Promise<void> {
    await this.redis.del(QUEUE_KEY);
    this.logger.info("Queue cleared");
  }
}
