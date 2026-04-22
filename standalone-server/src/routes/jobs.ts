import { Router } from "express";
import { randomUUID } from "node:crypto";
import type { Services } from "../services/index.js";
import type { JobQueue } from "../worker/queue.js";
import { createJobRequestSchema } from "../types/job.js";
import { createAuthMiddleware } from "../middleware/auth.js";
import type { Logger } from "pino";

export function createJobsRouter(
	services: Services,
	queue: JobQueue,
	logger: Logger,
): Router {
	const router = Router();
	const authMiddleware = createAuthMiddleware(services.auth);

	router.post("/", authMiddleware, async (req, res) => {
		const startTime = Date.now();
		try {
			logger.info("POST /jobs - Request received");

			const parseStart = Date.now();
			const requestData = createJobRequestSchema.parse(req.body);
			logger.info({ duration: Date.now() - parseStart }, "Schema parsed");

			const jobId = randomUUID();
			const createdAt = new Date().toISOString();

			const createJobStart = Date.now();
			await services.jobStore.createJob({
				jobId,
				status: "queued",
				createdAt,
				webhookUrl: requestData.webhookUrl,
				webhookSecret: requestData.webhookSecret,
				clientJobId: requestData.clientJobId,
				config: requestData.config,
				data: requestData.data,
			});
			logger.info({ duration: Date.now() - createJobStart }, "Job created in store");

			const enqueueStart = Date.now();
			await queue.enqueue(jobId);
			logger.info({ duration: Date.now() - enqueueStart }, "Job enqueued");

			logger.info(
				{ jobId, clientJobId: requestData.clientJobId, totalDuration: Date.now() - startTime },
				"Job created and enqueued",
			);

			const responseStart = Date.now();
			res.status(201).json({
				jobId,
				status: "queued",
				createdAt,
			});
			logger.info({ duration: Date.now() - responseStart }, "Response sent");
		} catch (error) {
			logger.error({ error }, "Failed to create job");

			if (error instanceof Error && "issues" in error) {
				res.status(400).json({
					error: "Validation error",
					details: (error as unknown as { issues: unknown[] }).issues,
				});
				return;
			}

			res.status(500).json({
				error: "Internal server error",
				message: error instanceof Error ? error.message : String(error),
			});
		}
	});

	router.get("/:jobId", authMiddleware, async (req, res) => {
		try {
			const { jobId } = req.params;

			const status = await services.jobStore.getJobStatus(jobId);

			if (!status) {
				res.status(404).json({
					error: "Not found",
					message: "Job not found",
				});
				return;
			}

			res.status(200).json(status);
		} catch (error) {
			logger.error({ error }, "Failed to get job status");

			res.status(500).json({
				error: "Internal server error",
				message: error instanceof Error ? error.message : String(error),
			});
		}
	});

	router.get("/:jobId/result", authMiddleware, async (req, res) => {
		try {
			const { jobId } = req.params;

			const getStart = Date.now();
			logger.info({ jobId: jobId }, "Started to get job status");
			const status = await services.jobStore.getJobStatus(jobId);
			logger.info({ duration: Date.now() - getStart, jobId: jobId }, "got job status");

			if (!status) {
				res.status(404).json({
					error: "Not found",
					message: "Job not found",
				});
				return;
			}

			if (status.status !== "completed") {
				res.status(400).json({
					error: "Bad request",
					message: `Job is in ${status.status} status, result not available`,
				});
				return;
			}

			const getResultStart = Date.now()
			logger.info({ jobId: jobId }, "Started to get job results");
			const result = await services.reportStore.getResult(jobId);
			logger.info({ duration: Date.now() - getResultStart, jobId: jobId }, "got job results");

			if (!result) {
				res.status(404).json({
					error: "Not found",
					message: "Result not found or expired",
				});
				return;
			}

			res.status(200).json(result);
		} catch (error) {
			logger.error({ error }, "Failed to get job result");

			res.status(500).json({
				error: "Internal server error",
				message: error instanceof Error ? error.message : String(error),
			});
		}
	});

	return router;
}
