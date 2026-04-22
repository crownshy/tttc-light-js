import type Redis from "ioredis";
import type { PipelineOutput } from "tttc-common/schema";
import type { Logger } from "pino";
import type { Config } from "../config.js";

const RESULT_KEY_PREFIX = "standalone:job:result:";

export class ReportStore {
  private resultTtl: number;

  constructor(
    private redis: Redis,
    private logger: Logger,
    config: Config,
  ) {
    this.resultTtl = config.jobs.resultTtl;
  }

  private getResultKey(jobId: string): string {
    return `${RESULT_KEY_PREFIX}${jobId}`;
  }

  async storeResult(jobId: string, result: PipelineOutput): Promise<void> {
    const key = this.getResultKey(jobId);
    const serialized = JSON.stringify(result);

    await this.redis.setex(key, this.resultTtl, serialized);

    this.logger.info({ jobId, ttl: this.resultTtl }, "Report result stored");
  }

  async getResult(jobId: string): Promise<PipelineOutput | null> {
    const key = this.getResultKey(jobId);
    const redisStart = Date.now();
    const data = await this.redis.get(key);
    const redisDuration = Date.now() - redisStart;

    if (!data) {
      return null;
    }

    const parseStart = Date.now();
    const result = JSON.parse(data) as PipelineOutput;
    const parseDuration = Date.now() - parseStart;

    this.logger.info(
      { jobId, redisDuration, parseDuration, dataSize: data.length },
      "getResult timing breakdown"
    );

    return result;
  }

  async deleteResult(jobId: string): Promise<void> {
    const key = this.getResultKey(jobId);
    await this.redis.del(key);
    this.logger.info({ jobId }, "Report result deleted");
  }

  async resultExists(jobId: string): Promise<boolean> {
    const key = this.getResultKey(jobId);
    const exists = await this.redis.exists(key);
    return exists === 1;
  }
}
