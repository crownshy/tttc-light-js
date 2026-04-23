import type { Logger } from "pino";
import {
  runPipeline,
  RedisPipelineStateStore,
  formatPipelineOutput,
  CacheServicesLive,
} from "pipeline-worker";
import type {
  PipelineInput,
  PipelineStepName,
} from "pipeline-worker";
import type { PipelineOutput } from "tttc-common/schema";
import { llmPipelineToSchema } from "tttc-common/transforms";
import type { JobStore } from "../services/job-store.js";
import type { ReportStore } from "../services/report-store.js";
import type { WebhookService } from "../services/webhook.js";
import type { JobMetadata } from "../types/job.js";
import type { WebhookSuccessPayload, WebhookFailurePayload } from "../types/webhook.js";

export class JobProcessor {
  private stateStore: RedisPipelineStateStore;

  constructor(
    private jobStore: JobStore,
    private reportStore: ReportStore,
    private webhook: WebhookService,
    private logger: Logger,
    cacheServices: ReturnType<typeof CacheServicesLive>,
  ) {
    this.stateStore = new RedisPipelineStateStore(cacheServices);
  }

  private convertJobToPipelineInput(metadata: JobMetadata): PipelineInput {
    const { config, data } = metadata;
    const { instructions, model, options } = config;

    const comments = data.map((row) => ({
      id: row.id,
      text: row.comment,
      speaker: row.interview || "participant",
    }));

    return {
      comments,
      clusteringConfig: {
        model_name: model,
        system_prompt: instructions.systemInstructions,
        user_prompt: instructions.clusteringInstructions,
      },
      claimsConfig: {
        model_name: model,
        system_prompt: instructions.systemInstructions,
        user_prompt: instructions.extractionInstructions,
      },
      dedupConfig: {
        model_name: model,
        system_prompt: instructions.systemInstructions,
        user_prompt: instructions.dedupInstructions,
      },
      summariesConfig: {
        model_name: model,
        system_prompt: instructions.systemInstructions,
        user_prompt: instructions.summariesInstructions,
      },
      cruxesConfig:
        options.cruxes && instructions.cruxInstructions
          ? {
              model_name: model,
              system_prompt: instructions.systemInstructions,
              user_prompt: instructions.cruxInstructions,
            }
          : undefined,
      openaiApiKey: process.env.OPENAI_API_KEY,
      anthropicApiKey: process.env.ANTHROPIC_API_KEY,
      enableCruxes: options.cruxes,
      enableWeave: false,
      sortStrategy: (options.sortStrategy || "numPeople") as "numPeople" | "numClaims",
    };
  }

  private calculateProgress(step: PipelineStepName): number {
    const progressMap: Record<PipelineStepName, number> = {
      clustering: 20,
      claims: 40,
      sort_and_deduplicate: 60,
      summaries: 80,
      cruxes: 90,
    };
    return progressMap[step] || 0;
  }

  async processJob(jobId: string): Promise<void> {
    const jobLogger = this.logger.child({ jobId });

    try {
      jobLogger.info("Starting job processing");

      const metadata = await this.jobStore.getJob(jobId);
      if (!metadata) {
        jobLogger.error("Job not found");
        return;
      }

      await this.jobStore.updateJobStatus(jobId, "processing", {
        startedAt: new Date().toISOString(),
      });

      const pipelineInput = this.convertJobToPipelineInput(metadata);

      const lockValue = `standalone-${jobId}`;

      // Acquire the pipeline lock before running
      const lockAcquired = await this.stateStore.acquirePipelineLock(jobId, lockValue);
      if (!lockAcquired) {
        throw new Error("Failed to acquire pipeline lock - another worker may be processing this job");
      }

      try {
        const result = await runPipeline(
          pipelineInput,
          {
            reportId: jobId,
            userId: "standalone-user",
            resumeFromState: false,
            lockValue,
            options: { enableWeave: false },
            onStepUpdate: async (step, status) => {
              if (status === "in_progress") {
                const progress = this.calculateProgress(step);
                await this.jobStore.updateJobStatus(jobId, "processing", {
                  processingStep: step,
                  progress,
                });
                jobLogger.info({ step, progress }, "Pipeline step started");
              }
            },
          },
          this.stateStore,
        );

        if (result.success) {
          await this.handleSuccess(jobId, metadata, result);
        } else {
          await this.handleFailure(
            jobId,
            metadata,
            result.error || new Error("Pipeline failed without error details")
          );
        }
      } finally {
        // Always release the lock when done
        await this.stateStore.releasePipelineLock(jobId, lockValue);
      }
    } catch (error) {
      jobLogger.error({ error }, "Unexpected error processing job");
      const metadata = await this.jobStore.getJob(jobId);
      if (metadata) {
        await this.handleFailure(jobId, metadata, error as Error);
      }
    }
  }

  private async handleSuccess(
    jobId: string,
    metadata: JobMetadata,
    result: Awaited<ReturnType<typeof runPipeline>>,
  ): Promise<void> {
    const jobLogger = this.logger.child({ jobId });

    try {
      const llmOutput = formatPipelineOutput(result, {
        config: {
          firebaseDetails: {
            reportId: jobId,
            userId: "standalone-user",
          },
          llm: {
            model: metadata.config.model,
          },
          instructions: metadata.config.instructions,
          options: {
            cruxes: metadata.config.options.cruxes,
            evaluations: false,
            sortStrategy: (metadata.config.options.sortStrategy || "numPeople") as "numPeople" | "numClaims",
          },
        },
        reportDetails: {
          title: metadata.config.title,
          description: metadata.config.description,
          question: metadata.config.question,
          filename: `${jobId}.json`,
        },
        data: metadata.data,
      });

      // Transform LLMPipelineOutput to PipelineOutput schema
      const pipelineOutput = llmPipelineToSchema(llmOutput);

      await this.reportStore.storeResult(jobId, pipelineOutput);

      await this.jobStore.updateJobStatus(jobId, "completed", {
        completedAt: new Date().toISOString(),
        progress: 100,
      });

      const webhookPayload: WebhookSuccessPayload = {
        event: "job.completed",
        jobId,
        clientJobId: metadata.clientJobId,
        timestamp: new Date().toISOString(),
        status: "completed",
        result: llmOutput,
        analytics: {
          totalDurationMs: result.state.totalDurationMs || 0,
          totalTokens: result.state.totalTokens || 0,
          totalCost: result.state.totalCost || 0,
          steps: Object.values(result.state.stepAnalytics).map((step) => ({
            name: step.stepName,
            durationMs: step.durationMs || 0,
            tokens: step.totalTokens || 0,
            cost: step.cost || 0,
          })),
        },
      };

      const deliveryResult = await this.webhook.deliver(
        metadata.webhookUrl,
        webhookPayload,
        metadata.webhookSecret,
      );

      await this.jobStore.updateWebhookDelivery(
        jobId,
        deliveryResult.success,
        deliveryResult.attempts,
        new Date().toISOString(),
      );

      jobLogger.info(
        {
          totalDurationMs: result.state.totalDurationMs,
          totalTokens: result.state.totalTokens,
          totalCost: result.state.totalCost,
          webhookDelivered: deliveryResult.success,
        },
        "Job completed successfully",
      );
    } catch (error) {
      jobLogger.error({ error }, "Failed to handle successful pipeline result");
      await this.handleFailure(jobId, metadata, error as Error);
    }
  }

  private async handleFailure(
    jobId: string,
    metadata: JobMetadata,
    error: Error,
  ): Promise<void> {
    const jobLogger = this.logger.child({ jobId });

    const errorMessage = error.message || "Unknown error";
    const errorStep = "processingStep" in error ? (error as unknown as { processingStep?: string }).processingStep : undefined;

    await this.jobStore.updateJobStatus(jobId, "failed", {
      completedAt: new Date().toISOString(),
      error: {
        message: errorMessage,
        step: errorStep,
        code: "name" in error ? error.name : undefined,
      },
    });

    const webhookPayload: WebhookFailurePayload = {
      event: "job.failed",
      jobId,
      clientJobId: metadata.clientJobId,
      timestamp: new Date().toISOString(),
      status: "failed",
      error: {
        message: errorMessage,
        step: errorStep,
        code: "name" in error ? error.name : undefined,
      },
    };

    const deliveryResult = await this.webhook.deliver(
      metadata.webhookUrl,
      webhookPayload,
      metadata.webhookSecret,
    );

    await this.jobStore.updateWebhookDelivery(
      jobId,
      deliveryResult.success,
      deliveryResult.attempts,
      new Date().toISOString(),
    );

    jobLogger.error(
      {
        error: errorMessage,
        webhookDelivered: deliveryResult.success,
      },
      "Job failed",
    );
  }
}
