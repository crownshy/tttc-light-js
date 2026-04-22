import crypto from "node:crypto";
import type { Logger } from "pino";
import type { Config } from "../config.js";
import type { WebhookPayload, WebhookDeliveryResult } from "../types/webhook.js";

export class WebhookService {
  private retryAttempts: number;
  private retryDelayMs: number;
  private timeoutMs: number;

  constructor(
    private logger: Logger,
    config: Config,
  ) {
    this.retryAttempts = config.webhook.retryAttempts;
    this.retryDelayMs = config.webhook.retryDelayMs;
    this.timeoutMs = config.webhook.timeoutMs;
  }

  private generateSignature(timestamp: string, body: string, secret: string): string {
    const payload = `${timestamp}.${body}`;
    const hmac = crypto.createHmac("sha256", secret);
    hmac.update(payload);
    return `sha256=${hmac.digest("hex")}`;
  }

  async deliver(
    url: string,
    payload: WebhookPayload,
    secret?: string
  ): Promise<WebhookDeliveryResult> {
    const body = JSON.stringify(payload);
    const timestamp = Math.floor(Date.now() / 1000).toString();

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "X-Webhook-Timestamp": timestamp,
      "X-Job-Id": payload.jobId,
      "User-Agent": "TTTC-Standalone/1.0",
    };

    if (secret) {
      headers["X-Webhook-Signature"] = this.generateSignature(timestamp, body, secret);
    }

    let lastError: string | undefined;
    let attempt = 0;

    while (attempt < this.retryAttempts) {
      attempt++;

      try {
        this.logger.info(
          { url, jobId: payload.jobId, attempt, maxAttempts: this.retryAttempts },
          "Attempting webhook delivery"
        );

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

        const response = await fetch(url, {
          method: "POST",
          headers,
          body,
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (response.ok) {
          this.logger.info(
            { url, jobId: payload.jobId, attempt, status: response.status },
            "Webhook delivered successfully"
          );
          return { success: true, attempts: attempt };
        }

        lastError = `HTTP ${response.status}: ${response.statusText}`;
        this.logger.warn(
          { url, jobId: payload.jobId, attempt, status: response.status, error: lastError },
          "Webhook delivery failed"
        );
      } catch (error) {
        if (error instanceof Error) {
          lastError = error.message;
        } else {
          lastError = String(error);
        }

        this.logger.warn(
          { url, jobId: payload.jobId, attempt, error: lastError },
          "Webhook delivery error"
        );
      }

      if (attempt < this.retryAttempts) {
        const delay = this.retryDelayMs * Math.pow(2, attempt - 1);
        this.logger.info(
          { url, jobId: payload.jobId, delayMs: delay },
          "Waiting before retry"
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }

    this.logger.error(
      { url, jobId: payload.jobId, attempts: attempt, lastError },
      "Webhook delivery failed after all retries"
    );

    return { success: false, attempts: attempt, lastError };
  }
}
