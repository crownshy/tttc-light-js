# Standalone TTTC API Server

A standalone API server for TTTC (Together Through Conversations) analysis without GCP dependencies. Uses Redis for job tracking and webhook callbacks for delivering results.

## Features

- Simple API key authentication
- Redis-based job queue and storage
- In-process background worker
- Webhook callbacks for job completion
- 24-hour TTL for completed reports
- Resume capability for failed jobs

## Prerequisites

- Node.js >= 20
- Redis server
- OpenAI API key and/or Anthropic API key

## Installation

```bash
# Install dependencies from repository root
pnpm install

# Copy environment template
cp standalone-server/.env.example standalone-server/.env

# Edit .env with your configuration
```

## Configuration

Create `standalone-server/.env` with:

```bash
# Server
PORT=8082
NODE_ENV=development

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0

# LLM API Keys (at least one required)
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...

# Authentication
API_KEYS=your-api-key,another-key

# Job Processing
JOB_CONCURRENCY=2
JOB_TIMEOUT_MS=1800000
JOB_RESULT_TTL=86400

# Webhook
WEBHOOK_RETRY_ATTEMPTS=3
WEBHOOK_RETRY_DELAY_MS=5000
WEBHOOK_TIMEOUT_MS=30000

# Logging
LOG_LEVEL=info
```

## Usage

### Start the server

```bash
# Development mode (with auto-reload)
pnpm --filter=standalone-server run dev

# Production mode
pnpm --filter=standalone-server run build
pnpm --filter=standalone-server run start
```

### Submit a job

```bash
curl -X POST http://localhost:8082/api/v1/jobs \
  -H "Content-Type: application/json" \
  -H "X-API-Key: test-key" \
  -d '{
    "data": [
      {"id": "1", "comment": "Example comment", "interview": "participant1"},
      {"id": "2", "comment": "Another comment", "interview": "participant2"}
    ],
    "config": {
      "title": "My Analysis",
      "description": "Analysis description",
      "question": "What are the main themes?",
      "model": "gpt-4o",
      "instructions": {
        "systemInstructions": "You are analyzing survey responses.",
        "clusteringInstructions": "Group similar responses together.",
        "extractionInstructions": "Extract key claims from each group.",
        "dedupInstructions": "Remove duplicate claims.",
        "summariesInstructions": "Summarize each topic.",
        "outputLanguage": "en"
      },
      "options": {
        "cruxes": false,
        "sortStrategy": "numPeople"
      }
    },
    "webhookUrl": "https://your-domain.com/webhook",
    "webhookSecret": "optional-secret-for-signature",
    "clientJobId": "optional-idempotency-key"
  }'
```

Response:

```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "queued",
  "createdAt": "2024-01-20T12:00:00.000Z"
}
```

#### Default Prompts

All instruction fields in the `config.instructions` object are **optional**. If you don't provide them, the server will use production-quality default prompts that:

- Are specifically designed for the TTTC analysis pipeline
- Include proper JSON formatting instructions (required for OpenAI models)
- Have been tested and optimized for clustering, extraction, deduplication, and summarization

**Minimal request example** (using all defaults):

```bash
curl -X POST http://localhost:8082/api/v1/jobs \
  -H "Content-Type: application/json" \
  -H "X-API-Key: test-key" \
  -d '{
    "data": [
      {"id": "1", "comment": "Example comment", "interview": "participant1"}
    ],
    "config": {
      "title": "My Analysis",
      "description": "Analysis description",
      "question": "What are the main themes?",
      "model": "gpt-4o",
      "instructions": {},
      "options": {
        "cruxes": false,
        "sortStrategy": "numPeople"
      }
    },
    "webhookUrl": "https://your-domain.com/webhook"
  }'
```

**When to use custom instructions:**
- You need output in a specific language (set `outputLanguage`)
- Your use case requires domain-specific terminology
- You want to adjust the level of detail in summaries
- You need to customize the grouping or deduplication logic

**Available instruction fields** (all optional):
- `systemInstructions` - System-level instructions for the LLM
- `clusteringInstructions` - How to group comments into topics
- `extractionInstructions` - How to extract claims from comments
- `dedupInstructions` - How to deduplicate similar claims
- `summariesInstructions` - How to generate topic summaries
- `cruxInstructions` - How to find controversial points (when `options.cruxes: true`)
- `outputLanguage` - Target language for output (e.g., "en", "es", "fr")

### Check job status

```bash
curl http://localhost:8082/api/v1/jobs/{jobId} \
  -H "X-API-Key: your-api-key"
```

Response:

```json
{
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "processing",
  "processingStep": "clustering",
  "progress": 20,
  "createdAt": "2024-01-20T12:00:00.000Z",
  "startedAt": "2024-01-20T12:00:01.000Z"
}
```

### Retrieve result

```bash
curl http://localhost:8082/api/v1/jobs/{jobId}/result \
  -H "X-API-Key: your-api-key"
```

Returns the full PipelineOutput JSON (only available for completed jobs, expires after 24 hours).

### Health check

```bash
curl http://localhost:8082/api/v1/health
```

Response:

```json
{
  "status": "healthy",
  "redis": "connected",
  "activeJobs": 2,
  "uptime": 3600
}
```

## Webhooks

When a job completes (successfully or with failure), a webhook is sent to the URL you provided.

### Success Webhook

```json
{
  "event": "job.completed",
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "clientJobId": "your-idempotency-key",
  "timestamp": "2024-01-20T12:05:00.000Z",
  "status": "completed",
  "result": { ... },
  "analytics": {
    "totalDurationMs": 45000,
    "totalTokens": 12500,
    "totalCost": 0.15,
    "steps": [
      { "name": "clustering", "durationMs": 10000, "tokens": 3000, "cost": 0.03 }
    ]
  }
}
```

### Failure Webhook

```json
{
  "event": "job.failed",
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "clientJobId": "your-idempotency-key",
  "timestamp": "2024-01-20T12:05:00.000Z",
  "status": "failed",
  "error": {
    "message": "API rate limit exceeded",
    "step": "clustering",
    "code": "RateLimitError"
  }
}
```

### Webhook Headers

```
Content-Type: application/json
X-Webhook-Signature: sha256=<hmac-sha256-hex>
X-Webhook-Timestamp: <unix-timestamp>
X-Job-Id: <job-id>
User-Agent: TTTC-Standalone/1.0
```

### Verifying Webhook Signatures

If you provided a `webhookSecret`, verify the signature:

```javascript
const crypto = require('crypto');

function verifyWebhookSignature(payload, timestamp, signature, secret) {
  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${payload}`)
    .digest('hex');

  return `sha256=${expectedSignature}` === signature;
}
```

### Webhook Retry Logic

- 3 attempts with exponential backoff: 5s, 30s, 2min
- 30s timeout per attempt
- Delivery status tracked in job metadata

## API Reference

### POST /api/v1/jobs

Submit a new analysis job.

**Headers:**
- `X-API-Key` (required): Your API key
- `Content-Type`: application/json

**Request Body:**
- `data` (array, required): Array of source rows with `id`, `comment`, `interview` fields
- `config` (object, required): Job configuration
  - `title` (string, required): Report title
  - `description` (string, required): Report description
  - `question` (string, required): Analysis question
  - `model` (string, required): LLM model name (e.g., "gpt-4o", "claude-3-5-sonnet-20241022")
  - `instructions` (object, required): Prompt instructions for each pipeline step
  - `options` (object, required): Processing options
- `webhookUrl` (string, required): URL to receive completion webhook
- `webhookSecret` (string, optional): Secret for webhook signature verification
- `clientJobId` (string, optional): Client-provided idempotency key

**Response:** 201 Created

### GET /api/v1/jobs/:jobId

Get job status.

**Headers:**
- `X-API-Key` (required): Your API key

**Response:** 200 OK

### GET /api/v1/jobs/:jobId/result

Retrieve completed job result.

**Headers:**
- `X-API-Key` (required): Your API key

**Response:** 200 OK (returns PipelineOutput JSON)

### GET /api/v1/health

Health check endpoint (no authentication required).

**Response:** 200 OK (healthy) or 503 Service Unavailable (degraded)

## Redis Data Structure

### Job Metadata
- Key: `standalone:job:{jobId}`
- Type: Hash
- TTL: 48 hours
- Fields: status, processingStep, progress, timestamps, config, data, webhookUrl, etc.

### Job Queue
- Key: `standalone:job:queue`
- Type: List
- Operations: RPUSH (enqueue), BLPOP (dequeue)

### Report Results
- Key: `standalone:job:result:{jobId}`
- Type: String (JSON)
- TTL: 24 hours

### Pipeline State
- Reused from pipeline-worker
- Keys: `pipeline:state:{jobId}`, `pipeline:lock:{jobId}`

## Development

```bash
# Run tests
pnpm --filter=standalone-server run test

# Type check
pnpm --filter=standalone-server run build

# Lint
pnpm --filter=standalone-server run lint
```

## Troubleshooting

### Redis connection errors

Check Redis is running:
```bash
redis-cli ping
```

### Job stuck in processing

Check worker logs for errors. Jobs can be resumed from their last successful step if the worker restarts.

### Webhook not delivered

Check webhook delivery status in job metadata. The server retries 3 times with exponential backoff.

### Result not found

Results expire after 24 hours. Make sure to retrieve results before expiration or rely on the webhook callback.

## Architecture

```
Client → API Server → Job Store (Redis)
                   ↓
              Job Queue (Redis)
                   ↓
            Background Worker
                   ↓
          Pipeline Processor
                   ↓
         Report Store (Redis, 24hr TTL)
                   ↓
            Webhook Callback
```

The server uses the same pipeline-worker code as the full TTTC system, but replaces GCP dependencies (Pub/Sub, GCS, Firestore) with Redis and webhooks.
