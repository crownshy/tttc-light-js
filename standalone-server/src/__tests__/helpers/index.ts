import type { Config } from "../../config.js";

export function createTestConfig(overrides?: Partial<Config>): Config {
  return {
    port: 8082,
    nodeEnv: "test",
    redis: {
      host: "localhost",
      port: 6379,
      db: 1, // Use different DB for tests
    },
    llm: {
      openaiApiKey: "test-openai-key",
      anthropicApiKey: "test-anthropic-key",
    },
    auth: {
      apiKeys: ["test-key"],
    },
    jobs: {
      concurrency: 1,
      timeoutMs: 30000,
      resultTtl: 3600,
    },
    webhook: {
      retryAttempts: 2,
      retryDelayMs: 1000,
      timeoutMs: 5000,
    },
    logging: {
      level: "error",
    },
    ...overrides,
  };
}
