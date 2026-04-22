import { z } from "zod";
import dotenv from "dotenv";

dotenv.config();

const configSchema = z.object({
  port: z.coerce.number().default(8082),
  nodeEnv: z.enum(["development", "production", "test"]).default("development"),

  redis: z.object({
    host: z.string().default("localhost"),
    port: z.coerce.number().default(6379),
    password: z.string().optional(),
    db: z.coerce.number().default(0),
  }),

  llm: z.object({
    openaiApiKey: z.string().optional(),
    anthropicApiKey: z.string().optional(),
  }).refine(
    (data) => data.openaiApiKey || data.anthropicApiKey,
    "At least one LLM API key must be provided"
  ),

  auth: z.object({
    apiKeys: z.string().transform((val) => val.split(",").map((k) => k.trim())),
  }),

  jobs: z.object({
    concurrency: z.coerce.number().default(2),
    timeoutMs: z.coerce.number().default(1800000),
    resultTtl: z.coerce.number().default(86400),
  }),

  webhook: z.object({
    retryAttempts: z.coerce.number().default(3),
    retryDelayMs: z.coerce.number().default(5000),
    timeoutMs: z.coerce.number().default(30000),
  }),

  logging: z.object({
    level: z.enum(["trace", "debug", "info", "warn", "error", "fatal"]).default("info"),
  }),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(): Config {
  const rawConfig = {
    port: process.env.PORT,
    nodeEnv: process.env.NODE_ENV,

    redis: {
      host: process.env.REDIS_HOST,
      port: process.env.REDIS_PORT,
      password: process.env.REDIS_PASSWORD,
      db: process.env.REDIS_DB,
    },

    llm: {
      openaiApiKey: process.env.OPENAI_API_KEY,
      anthropicApiKey: process.env.ANTHROPIC_API_KEY,
    },

    auth: {
      apiKeys: process.env.API_KEYS || "",
    },

    jobs: {
      concurrency: process.env.JOB_CONCURRENCY,
      timeoutMs: process.env.JOB_TIMEOUT_MS,
      resultTtl: process.env.JOB_RESULT_TTL,
    },

    webhook: {
      retryAttempts: process.env.WEBHOOK_RETRY_ATTEMPTS,
      retryDelayMs: process.env.WEBHOOK_RETRY_DELAY_MS,
      timeoutMs: process.env.WEBHOOK_TIMEOUT_MS,
    },

    logging: {
      level: process.env.LOG_LEVEL,
    },
  };

  return configSchema.parse(rawConfig);
}
