import type Redis from "ioredis";
import type { JobMetadata, JobStatus, JobStatusResponse } from "../types/job.js";
import type { Logger } from "pino";

const JOB_KEY_PREFIX = "standalone:job:";
const JOB_TTL = 48 * 60 * 60; // 48 hours in seconds

export class JobStore {
	constructor(
		private redis: Redis,
		private logger: Logger,
	) { }

	private getJobKey(jobId: string): string {
		return `${JOB_KEY_PREFIX}${jobId}`;
	}

	async createJob(metadata: JobMetadata): Promise<void> {
		const key = this.getJobKey(metadata.jobId);

		const data: Record<string, string> = {
			status: metadata.status,
			createdAt: metadata.createdAt,
			webhookUrl: metadata.webhookUrl,
			config: JSON.stringify(metadata.config),
			data: JSON.stringify(metadata.data),
		};

		if (metadata.webhookSecret) {
			data.webhookSecret = metadata.webhookSecret;
		}
		if (metadata.clientJobId) {
			data.clientJobId = metadata.clientJobId;
		}

		await this.redis.hset(key, data);
		await this.redis.expire(key, JOB_TTL);

		this.logger.info({ jobId: metadata.jobId }, "Job created in store");
	}

	async getJob(jobId: string): Promise<JobMetadata | null> {
		const key = this.getJobKey(jobId);
		const redisStart = Date.now();
		const data = await this.redis.hgetall(key);
		const redisDuration = Date.now() - redisStart;

		if (!data || Object.keys(data).length === 0) {
			return null;
		}

		const parseStart = Date.now();
		const metadata: JobMetadata = {
			jobId,
			status: data.status as JobStatus,
			createdAt: data.createdAt,
			webhookUrl: data.webhookUrl,
			config: JSON.parse(data.config),
			data: JSON.parse(data.data),
		};
		const parseDuration = Date.now() - parseStart;

		this.logger.info({ jobId, redisDuration, parseDuration }, "getJob timing breakdown");

		if (data.processingStep) metadata.processingStep = data.processingStep;
		if (data.progress) metadata.progress = Number.parseFloat(data.progress);
		if (data.startedAt) metadata.startedAt = data.startedAt;
		if (data.completedAt) metadata.completedAt = data.completedAt;
		if (data.webhookSecret) metadata.webhookSecret = data.webhookSecret;
		if (data.webhookDelivered) metadata.webhookDelivered = data.webhookDelivered === "true";
		if (data.webhookAttempts) metadata.webhookAttempts = Number.parseInt(data.webhookAttempts, 10);
		if (data.webhookLastAttempt) metadata.webhookLastAttempt = data.webhookLastAttempt;
		if (data.clientJobId) metadata.clientJobId = data.clientJobId;
		if (data.error) {
			metadata.error = JSON.parse(data.error);
		}

		return metadata;
	}

	async updateJobStatus(
		jobId: string,
		status: JobStatus,
		updates?: {
			processingStep?: string;
			progress?: number;
			startedAt?: string;
			completedAt?: string;
			error?: { message: string; step?: string; code?: string };
		}
	): Promise<void> {
		const key = this.getJobKey(jobId);

		const data: Record<string, string | number> = { status };

		if (updates?.processingStep) data.processingStep = updates.processingStep;
		if (updates?.progress !== undefined) data.progress = updates.progress;
		if (updates?.startedAt) data.startedAt = updates.startedAt;
		if (updates?.completedAt) data.completedAt = updates.completedAt;
		if (updates?.error) data.error = JSON.stringify(updates.error);

		await this.redis.hset(key, data);

		this.logger.info({ jobId, status, updates }, "Job status updated");
	}

	async updateWebhookDelivery(
		jobId: string,
		delivered: boolean,
		attempts: number,
		lastAttempt: string
	): Promise<void> {
		const key = this.getJobKey(jobId);

		await this.redis.hset(key, {
			webhookDelivered: delivered.toString(),
			webhookAttempts: attempts.toString(),
			webhookLastAttempt: lastAttempt,
		});

		this.logger.info({ jobId, delivered, attempts }, "Webhook delivery status updated");
	}

	async getJobStatus(jobId: string): Promise<JobStatusResponse | null> {
		const metadata = await this.getJob(jobId);
		if (!metadata) {
			return null;
		}

		return {
			jobId: metadata.jobId,
			status: metadata.status,
			processingStep: metadata.processingStep,
			progress: metadata.progress,
			createdAt: metadata.createdAt,
			startedAt: metadata.startedAt,
			completedAt: metadata.completedAt,
			error: metadata.error,
			webhookDelivered: metadata.webhookDelivered,
		};
	}

	async deleteJob(jobId: string): Promise<void> {
		const key = this.getJobKey(jobId);
		await this.redis.del(key);
		this.logger.info({ jobId }, "Job deleted from store");
	}
}
