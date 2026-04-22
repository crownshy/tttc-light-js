# Webhook Specification

The standalone TTTC API server sends webhook notifications when jobs complete or fail.

## Webhook Events

### job.completed

Sent when a job finishes successfully.

```json
{
  "event": "job.completed",
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "clientJobId": "optional-client-provided-id",
  "timestamp": "2024-01-20T12:05:00.000Z",
  "status": "completed",
  "result": {
    "tree": [...],
    "analytics": {...},
    ...
  },
  "analytics": {
    "totalDurationMs": 45000,
    "totalTokens": 12500,
    "totalCost": 0.15,
    "steps": [
      {
        "name": "clustering",
        "durationMs": 10000,
        "tokens": 3000,
        "cost": 0.03
      },
      {
        "name": "claims",
        "durationMs": 15000,
        "tokens": 4500,
        "cost": 0.05
      }
    ]
  }
}
```

### job.failed

Sent when a job fails.

```json
{
  "event": "job.failed",
  "jobId": "550e8400-e29b-41d4-a716-446655440000",
  "clientJobId": "optional-client-provided-id",
  "timestamp": "2024-01-20T12:05:00.000Z",
  "status": "failed",
  "error": {
    "message": "API rate limit exceeded",
    "step": "clustering",
    "code": "RateLimitError"
  }
}
```

## HTTP Headers

All webhook requests include these headers:

| Header | Description | Example |
|--------|-------------|---------|
| `Content-Type` | Always `application/json` | `application/json` |
| `X-Webhook-Signature` | HMAC-SHA256 signature (if secret provided) | `sha256=abc123...` |
| `X-Webhook-Timestamp` | Unix timestamp in seconds | `1705752300` |
| `X-Job-Id` | The job identifier | `550e8400-e29b-41d4-a716-446655440000` |
| `User-Agent` | Identifies the webhook source | `TTTC-Standalone/1.0` |

## Signature Verification

If you provided a `webhookSecret` when creating the job, you should verify the webhook signature to ensure it came from your server.

### Signature Format

The signature is computed as:

```
HMAC-SHA256(timestamp.body, webhookSecret)
```

Where:
- `timestamp` is the value from the `X-Webhook-Timestamp` header
- `body` is the raw JSON request body
- `webhookSecret` is your secret

The signature is sent as `sha256={hex-encoded-hmac}` in the `X-Webhook-Signature` header.

### Node.js Verification Example

```javascript
const crypto = require('crypto');

function verifyWebhookSignature(req) {
  const signature = req.headers['x-webhook-signature'];
  const timestamp = req.headers['x-webhook-timestamp'];
  const body = JSON.stringify(req.body);
  const secret = process.env.WEBHOOK_SECRET;

  // Construct the signed payload
  const payload = `${timestamp}.${body}`;

  // Compute expected signature
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(payload);
  const expectedSignature = `sha256=${hmac.digest('hex')}`;

  // Constant-time comparison to prevent timing attacks
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature)
  );
}

// Express middleware example
app.post('/webhook', (req, res) => {
  if (!verifyWebhookSignature(req)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  // Process webhook
  const event = req.body;
  console.log('Received webhook:', event.event, event.jobId);

  res.status(200).json({ received: true });
});
```

### Python Verification Example

```python
import hmac
import hashlib
import time

def verify_webhook_signature(signature: str, timestamp: str, body: str, secret: str) -> bool:
    """Verify webhook signature."""
    payload = f"{timestamp}.{body}"
    expected_signature = hmac.new(
        secret.encode('utf-8'),
        payload.encode('utf-8'),
        hashlib.sha256
    ).hexdigest()
    expected_signature = f"sha256={expected_signature}"

    # Constant-time comparison
    return hmac.compare_digest(signature, expected_signature)

# Flask example
@app.route('/webhook', methods=['POST'])
def webhook():
    signature = request.headers.get('X-Webhook-Signature')
    timestamp = request.headers.get('X-Webhook-Timestamp')
    body = request.get_data(as_text=True)
    secret = os.environ['WEBHOOK_SECRET']

    if not verify_webhook_signature(signature, timestamp, body, secret):
        return jsonify({'error': 'Invalid signature'}), 401

    event = request.json
    print(f"Received webhook: {event['event']} {event['jobId']}")

    return jsonify({'received': True})
```

## Replay Protection

To prevent replay attacks, you should:

1. **Check the timestamp**: Reject webhooks older than 5 minutes
2. **Track processed webhooks**: Store processed `jobId` values and reject duplicates

```javascript
function verifyWebhookFreshness(timestamp) {
  const now = Math.floor(Date.now() / 1000);
  const age = now - parseInt(timestamp);
  const MAX_AGE = 300; // 5 minutes

  if (age > MAX_AGE) {
    throw new Error('Webhook too old');
  }
}
```

## Retry Logic

The server automatically retries failed webhook deliveries:

- **Attempts**: 3 total attempts
- **Backoff**: Exponential (5s, 30s, 2min)
- **Timeout**: 30 seconds per attempt
- **Success criteria**: HTTP 2xx response

### Handling Retries

Your webhook endpoint should be **idempotent** since the same webhook may be delivered multiple times. Use the `jobId` to track which jobs you've already processed.

```javascript
const processedJobs = new Set();

app.post('/webhook', async (req, res) => {
  const { jobId, event } = req.body;

  // Check if already processed
  if (processedJobs.has(jobId)) {
    console.log('Duplicate webhook, already processed:', jobId);
    return res.status(200).json({ received: true });
  }

  // Process the webhook
  await handleWebhook(req.body);

  // Mark as processed
  processedJobs.add(jobId);

  res.status(200).json({ received: true });
});
```

## Response Codes

Your webhook endpoint should return:

| Code | Meaning | Server Action |
|------|---------|---------------|
| 2xx | Success | Stop retrying |
| 4xx | Client error | Stop retrying (permanent failure) |
| 5xx | Server error | Retry with backoff |
| Timeout | No response | Retry with backoff |

## Testing Webhooks Locally

### Using webhook.site

For quick testing, use [webhook.site](https://webhook.site):

1. Visit webhook.site and copy your unique URL
2. Use that URL as your `webhookUrl` when creating a job
3. View incoming webhooks in real-time on the webhook.site page

### Using ngrok

For testing with your local server:

```bash
# Start your local webhook server
node webhook-server.js

# Expose it via ngrok
ngrok http 3000

# Use the ngrok URL in your job request
curl -X POST http://localhost:8082/api/v1/jobs \
  -H "X-API-Key: test-key" \
  -d '{"webhookUrl": "https://abc123.ngrok.io/webhook", ...}'
```

### Mock Webhook Server

Simple Express server for testing:

```javascript
const express = require('express');
const app = express();
app.use(express.json());

app.post('/webhook', (req, res) => {
  console.log('Received webhook:');
  console.log(JSON.stringify(req.body, null, 2));
  console.log('Headers:', req.headers);

  res.status(200).json({ received: true });
});

app.listen(3000, () => {
  console.log('Webhook server listening on port 3000');
});
```

## Webhook Delivery Status

You can check webhook delivery status via the job status endpoint:

```bash
curl http://localhost:8082/api/v1/jobs/{jobId} \
  -H "X-API-Key: test-key"
```

Response includes:

```json
{
  "jobId": "...",
  "status": "completed",
  "webhookDelivered": true,
  ...
}
```

The job metadata in Redis also tracks:
- `webhookAttempts`: Number of delivery attempts
- `webhookLastAttempt`: Timestamp of last attempt
- `webhookDelivered`: Whether delivery succeeded

## Best Practices

1. **Verify signatures**: Always verify webhook signatures in production
2. **Handle retries**: Make your webhook endpoint idempotent
3. **Return quickly**: Process webhooks asynchronously, respond with 200 immediately
4. **Check timestamps**: Reject webhooks older than 5 minutes
5. **Log everything**: Log all webhook deliveries for debugging
6. **Use HTTPS**: Always use HTTPS webhook URLs in production
7. **Monitor failures**: Alert on webhook delivery failures

## Security Considerations

- **Signature verification**: Required for production
- **IP allowlist**: Consider restricting to known IPs (if using fixed infrastructure)
- **Rate limiting**: Implement rate limiting on your webhook endpoint
- **TLS**: Always use HTTPS webhook URLs
- **Secret rotation**: Rotate webhook secrets periodically
