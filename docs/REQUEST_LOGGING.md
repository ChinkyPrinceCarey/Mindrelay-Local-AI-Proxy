# Request Logging Guide

## Overview

mindrelay now includes comprehensive request/response logging to help debug provider issues. When enabled, it logs:

1. **Incoming requests** - What Android Studio sends to the proxy
2. **Transformed requests** - What the proxy sends to the upstream provider
3. **Upstream responses** - What the provider returns (status, body, chunks)
4. **Errors** - Any failures with full context

## Enabling Logging

Set the `REQUEST_LOG` environment variable:

```bash
REQUEST_LOG=true npm run dev
```

Or for production:

```bash
REQUEST_LOG=true npm start
```

## Log Location

By default, logs are written to `/tmp/mindrelay-logs/`.

To change the location:

```bash
LOG_DIR=/path/to/logs REQUEST_LOG=true npm start
```

## Log File Naming

Each log file follows this pattern:

```
{timestamp}-{requestId}-{phase}.json
```

Example:
```
2026-06-28T17-05-35-123Z-req-1719594335123-a1b2c3-incoming.json
2026-06-28T17-05-35-123Z-req-1719594335123-a1b2c3-transformed.json
2026-06-28T17-05-35-456Z-req-1719594335123-a1b2c3-upstream_response.json
```

The `requestId` correlates all logs for a single request.

## Log Phases

### 1. `incoming` - Original Request from Android Studio

Contains the raw request body before any transformations.

**What to look for:**
- `messages` array structure
- `model` field
- `stream` flag
- Any unexpected fields

**Example:**
```json
{
  "timestamp": "2026-06-28T17:05:35.123Z",
  "requestId": "req-1719594335123-a1b2c3",
  "provider": "kimi",
  "phase": "incoming",
  "data": {
    "model": "kimi-k2.5",
    "messages": [
      {"role": "user", "content": "Hello"},
      {"role": "assistant", "content": "Hi!", "reasoning_content": "..."},
      {"role": "user", "content": "How are you?"}
    ],
    "stream": true
  },
  "metadata": {
    "model": "kimi-k2.5",
    "messageCount": 3,
    "stream": true,
    "hasThinking": false
  }
}
```

### 2. `transformed` - Request Sent to Provider

Contains the request after provider-specific transformations (reasoning injection, thinking params, etc.).

**What to look for:**
- Changes to `messages` array (reasoning_content added/removed)
- `thinking` parameter added/modified
- Any fields stripped or added

**Example:**
```json
{
  "timestamp": "2026-06-28T17:05:35.124Z",
  "requestId": "req-1719594335123-a1b2c3",
  "provider": "kimi",
  "phase": "transformed",
  "data": {
    "model": "kimi-k2.5",
    "messages": [
      {"role": "user", "content": "Hello"},
      {"role": "assistant", "content": "Hi!"},  // reasoning_content stripped
      {"role": "user", "content": "How are you?"}
    ],
    "stream": true,
    "thinking": {"type": "enabled"}
  },
  "metadata": {
    "model": "kimi-k2.5",
    "messageCount": 3,
    "stream": true,
    "hasThinking": true,
    "thinking": {"type": "enabled"}
  }
}
```

### 3. `upstream_response` - Response from Provider

For non-streaming: Contains the full response body.
For streaming: Contains summary (chunk count, first/last chunk, accumulated content).

**What to look for:**
- `status` code (should be 200)
- `choices` array
- `usage` stats
- For streaming: `chunkCount`, `accumulatedContent`, `accumulatedReasoning`

**Example (non-streaming):**
```json
{
  "timestamp": "2026-06-28T17:05:35.456Z",
  "requestId": "req-1719594335123-a1b2c3",
  "provider": "kimi",
  "phase": "upstream_response",
  "data": {
    "id": "chatcmpl-...",
    "choices": [
      {
        "message": {
          "role": "assistant",
          "content": "I'm doing well!",
          "reasoning_content": "The user asked how I am..."
        },
        "finish_reason": "stop"
      }
    ],
    "usage": {
      "prompt_tokens": 25,
      "completion_tokens": 15,
      "total_tokens": 40
    }
  },
  "metadata": {
    "status": 200,
    "choices": 1,
    "usage": {...}
  }
}
```

**Example (streaming):**
```json
{
  "timestamp": "2026-06-28T17:05:35.789Z",
  "requestId": "req-1719594335123-a1b2c3",
  "provider": "kimi",
  "phase": "upstream_response",
  "data": {
    "chunkCount": 45,
    "firstChunk": {...},
    "lastChunk": {...},
    "accumulatedContent": "I'm doing well!",
    "accumulatedReasoning": "The user asked how I am...",
    "toolCallsCount": 0
  },
  "metadata": {
    "stream": true
  }
}
```

### 4. `error` - Request Failed

Contains error details when the upstream provider returns an error or the stream fails.

**What to look for:**
- `status` code (400, 401, 500, etc.)
- `body` with error message
- For streaming: `chunkCount` before failure

**Example:**
```json
{
  "timestamp": "2026-06-28T17:05:35.456Z",
  "requestId": "req-1719594335123-a1b2c3",
  "provider": "kimi",
  "phase": "error",
  "data": {
    "status": 400,
    "body": "{\"error\":{\"message\":\"Invalid request: tokenization failed\",\"type\":\"invalid_request_error\"}}"
  },
  "metadata": {
    "upstreamUrl": "https://api.moonshot.ai/v1/chat/completions"
  }
}
```

## Debugging Workflow

### Step 1: Reproduce the Issue

Run with logging enabled:

```bash
REQUEST_LOG=true npm run dev
```

Trigger the problematic request from Android Studio.

### Step 2: Find the Log Files

```bash
ls -la /tmp/mindrelay-logs/ | tail -10
```

Look for the most recent files.

### Step 3: Correlate by Request ID

All logs for a single request share the same `requestId`:

```bash
grep "req-1719594335123-a1b2c3" /tmp/mindrelay-logs/*.json
```

### Step 4: Compare Incoming vs Transformed

Check what transformations were applied:

```bash
# View incoming request
jq '.data.messages' /tmp/mindrelay-logs/*-incoming.json

# View transformed request
jq '.data.messages' /tmp/mindrelay-logs/*-transformed.json
```

Look for:
- Fields added/removed
- `reasoning_content` injected/stripped
- `thinking` parameter changes

### Step 5: Check Upstream Response

See what the provider returned:

```bash
# View response or error
jq '.data' /tmp/mindrelay-logs/*-upstream_response.json
jq '.data' /tmp/mindrelay-logs/*-error.json
```

### Step 6: Test with curl

Copy the transformed request and test directly:

```bash
jq '.data' /tmp/mindrelay-logs/*-transformed.json > /tmp/request.json

curl https://api.moonshot.ai/v1/chat/completions \
  -H "Authorization: Bearer YOUR_KEY" \
  -H "Content-Type: application/json" \
  -d @/tmp/request.json
```

If it fails with the same error → the transformed request is malformed.
If it succeeds → the proxy transport layer is modifying something.

## Common Issues to Look For

### Issue: "tokenization failed" (Kimi)

**Check:**
- `transformed` log: Are there unexpected fields in messages?
- `transformed` log: Is `reasoning_content` present for k2.5 (should be stripped)?
- `transformed` log: Is `thinking.keep` set for k2.5 (should NOT be)?

### Issue: "reasoning_content must be passed back" (DeepSeek)

**Check:**
- `incoming` log: Does Android Studio send assistant messages without `reasoning_content`?
- `transformed` log: Did the proxy inject `reasoning_content`?
- Previous `upstream_response` logs: Was reasoning cached from earlier turns?

### Issue: Streaming fragmentation

**Check:**
- `upstream_response` log: Look at `chunkCount` and `firstChunk`/`lastChunk`
- Server logs: Check for `\n\n\n` (triple newlines) in output

### Issue: Cache misses

**Check:**
- Multiple `incoming` logs: Compare assistant message content across turns
- `transformed` logs: Check if `reasoning_content` is injected or empty string
- Cache key computation: Is content exactly the same?

## Sharing Logs for Support

When reporting issues, include:

1. The `incoming` log (redact sensitive content if needed)
2. The `transformed` log
3. The `error` or `upstream_response` log
4. Server console output (the colored logs)

Example:

```bash
# Get all logs for a specific request
REQUEST_ID="req-1719594335123-a1b2c3"
cat /tmp/mindrelay-logs/*${REQUEST_ID}*.json > /tmp/debug-logs.json

# Share the file
```

## Disabling Logging

For production use, disable logging to avoid disk I/O:

```bash
npm start  # REQUEST_LOG not set = logging disabled
```

## Log Rotation

Logs are not automatically rotated. To clean up:

```bash
# Remove logs older than 7 days
find /tmp/mindrelay-logs -name "*.json" -mtime +7 -delete

# Remove all logs
rm -rf /tmp/mindrelay-logs/*
```
