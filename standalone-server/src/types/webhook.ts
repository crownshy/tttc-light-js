import { z } from "zod";
import type { PipelineOutput } from "tttc-common/schema";

export const webhookSuccessPayloadSchema = z.object({
  event: z.literal("job.completed"),
  jobId: z.string(),
  clientJobId: z.string().optional(),
  timestamp: z.string(),
  status: z.literal("completed"),
  result: z.record(z.unknown()),
  analytics: z.object({
    totalDurationMs: z.number(),
    totalTokens: z.number(),
    totalCost: z.number(),
    steps: z.array(z.object({
      name: z.string(),
      durationMs: z.number(),
      tokens: z.number(),
      cost: z.number(),
    })),
  }),
});

export type WebhookSuccessPayload = z.infer<typeof webhookSuccessPayloadSchema>;

export const webhookFailurePayloadSchema = z.object({
  event: z.literal("job.failed"),
  jobId: z.string(),
  clientJobId: z.string().optional(),
  timestamp: z.string(),
  status: z.literal("failed"),
  error: z.object({
    message: z.string(),
    step: z.string().optional(),
    code: z.string().optional(),
  }),
});

export type WebhookFailurePayload = z.infer<typeof webhookFailurePayloadSchema>;

export type WebhookPayload = WebhookSuccessPayload | WebhookFailurePayload;

export interface WebhookDeliveryResult {
  success: boolean;
  attempts: number;
  lastError?: string;
}
