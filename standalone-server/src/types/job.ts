import { z } from "zod";
import type { SourceRow } from "tttc-common/schema";
import {
  defaultSystemPrompt,
  defaultClusteringPrompt,
  defaultExtractionPrompt,
  defaultDedupPrompt,
  defaultSummariesPrompt,
  defaultCruxPrompt,
} from "tttc-common/prompts";

export const jobStatusSchema = z.enum(["queued", "processing", "completed", "failed"]);
export type JobStatus = z.infer<typeof jobStatusSchema>;

// Schema for source data rows
const sourceRowSchema = z.object({
  id: z.string(),
  comment: z.string(),
  interview: z.string().optional(),
  video: z.string().optional(),
  timestamp: z.string().optional(),
});

export const jobConfigSchema = z.object({
  title: z.string(),
  description: z.string(),
  question: z.string(),
  model: z.string(),
  instructions: z.object({
    systemInstructions: z.string().default(defaultSystemPrompt),
    clusteringInstructions: z.string().default(defaultClusteringPrompt),
    extractionInstructions: z.string().default(defaultExtractionPrompt),
    dedupInstructions: z.string().default(defaultDedupPrompt),
    summariesInstructions: z.string().default(defaultSummariesPrompt),
    cruxInstructions: z.string().default(defaultCruxPrompt),
    outputLanguage: z.string().optional(),
  }),
  options: z.object({
    cruxes: z.boolean(),
    sortStrategy: z.enum(["numPeople", "numClaims"]).optional(),
  }),
});

export type JobConfig = z.infer<typeof jobConfigSchema>;

export const createJobRequestSchema = z.object({
  data: z.array(sourceRowSchema),
  config: jobConfigSchema,
  webhookUrl: z.string().url(),
  webhookSecret: z.string().optional(),
  clientJobId: z.string().optional(),
});

export type CreateJobRequest = z.infer<typeof createJobRequestSchema>;

export interface JobMetadata {
  jobId: string;
  status: JobStatus;
  processingStep?: string;
  progress?: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  webhookUrl: string;
  webhookSecret?: string;
  webhookDelivered?: boolean;
  webhookAttempts?: number;
  webhookLastAttempt?: string;
  config: JobConfig;
  data: SourceRow[];
  error?: {
    message: string;
    step?: string;
    code?: string;
  };
  clientJobId?: string;
}

export interface JobStatusResponse {
  jobId: string;
  status: JobStatus;
  processingStep?: string;
  progress?: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  error?: {
    message: string;
    step?: string;
    code?: string;
  };
  webhookDelivered?: boolean;
}
