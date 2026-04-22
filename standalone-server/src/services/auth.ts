import type { Config } from "../config.js";

export class AuthService {
  private validApiKeys: Set<string>;

  constructor(config: Config) {
    this.validApiKeys = new Set(config.auth.apiKeys);
  }

  validateApiKey(apiKey: string | undefined): boolean {
    if (!apiKey) {
      return false;
    }
    return this.validApiKeys.has(apiKey);
  }

  isValidKey(apiKey: string): boolean {
    return this.validApiKeys.has(apiKey);
  }
}
