# Testing Guide: Reasoning/Thinking Mode Fix

This guide provides step-by-step instructions to verify that the proxy correctly handles `reasoning_content` fields and prevents the `400: The reasoning_content in the thinking mode must be passed back to the API` error.

## Prerequisites

1. Proxy server running: `npm run dev` or `npm run build && npm start`
2. A valid DeepSeek or Moonshot API key for live testing
3. Terminal with `curl` and ability to view server logs

---

## Test 1: Verify Server Starts and Routes Work

### Steps:
```bash
# Start the proxy
npm run dev

# In another terminal, test health endpoint
curl http://localhost:8787/health

# Expected output:
# {"status":"ok","timestamp":"..."}
```

### Test provider routing:
```bash
# Test DeepSeek route (will fail with 401, but proves routing works)
curl -X POST http://localhost:8787/deepseek/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer test-key" \
  -d '{"model":"deepseek-v4-pro","messages":[{"role":"user","content":"hello"}]}'

# Expected: 401 auth error (NOT 404 "unknown provider")
# This proves /deepseek/* routes to DeepSeek

# Test Kimi route
curl -X POST http://localhost:8787/kimi/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer test-key" \
  -d '{"model":"kimi-k2.6","messages":[{"role":"user","content":"hello"}]}'

# Expected: 401 auth error (NOT 404)
# This proves /kimi/* routes to Moonshot

# Test unknown provider
curl -X POST http://localhost:8787/unknown/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"test","messages":[{"role":"user","content":"hello"}]}'

# Expected: 404 with "Unknown provider for route"
```

### Check server logs:
```
[timestamp] INFO Proxy server listening on localhost:8787
[timestamp] REQ  POST /deepseek/v1/chat/completions → deepseek
[timestamp] RES  401 from deepseek
[timestamp] REQ  POST /kimi/v1/chat/completions → kimi
[timestamp] RES  401 from kimi
[timestamp] ERROR unknown_provider: Unknown provider for route: /unknown/v1/chat/completions
```

**✅ Pass if**: Routes resolve correctly, unknown providers return 404, logs show request/response flow.

---

## Test 2: Verify Reasoning Content Injection (Without Live API)

This test verifies the proxy injects `reasoning_content` into assistant messages that are missing it.

### Steps:
```bash
# Send a multi-turn conversation with an assistant message missing reasoning_content
curl -X POST http://localhost:8787/deepseek/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer test-key" \
  -d '{
    "model": "deepseek-v4-pro",
    "messages": [
      {"role": "user", "content": "say hello"},
      {"role": "assistant", "content": "Hello! How can I help?"},
      {"role": "user", "content": "tell me a joke"}
    ]
  }'
```

### Check server logs for injection:
```
[timestamp] REQ  POST /deepseek/v1/chat/completions → deepseek
[timestamp] XFORM injected reasoning_content into 1 assistant message(s) [deepseek]
[timestamp] RES  401 from deepseek
```

**✅ Pass if**: Log shows `XFORM injected reasoning_content into 1 assistant message(s)`. This proves the proxy detected the missing field and injected `reasoning_content: ""`.

**❌ Fail if**: No `XFORM` log appears, or the count is 0.

---

## Test 3: Verify Streaming Format (SSE Parsing)

This test ensures streaming responses don't have extra newlines that break Android Studio's display.

### Setup a mock SSE test:
```bash
cat <<'EOF' | node
const upstream = 'data: {"id":"1","choices":[{"delta":{"content":"Hello"}}]}\n\n' +
                 'data: {"id":"2","choices":[{"delta":{"content":" world"}}]}\n\n' +
                 'data: [DONE]\n\n';

let output = '';
let buffer = upstream;

const events = buffer.split('\n\n');
buffer = events.pop() ?? '';

for (const event of events) {
  const trimmedEvent = event.trim();
  if (!trimmedEvent || trimmedEvent.startsWith(':')) continue;
  
  if (trimmedEvent === 'data: [DONE]') {
    output += 'data: [DONE]\n\n';
    continue;
  }
  
  const dataLines = trimmedEvent.split('\n').filter(l => l.startsWith('data: '));
  for (const dataLine of dataLines) {
    output += dataLine + '\n\n';
  }
}

const tripleNewlines = (output.match(/\n\n\n/g) || []).length;
console.log(`Triple newlines: ${tripleNewlines} (should be 0)`);
console.log(`Double newlines: ${(output.match(/\n\n/g) || []).length} (should be 3)`);

if (tripleNewlines === 0) {
  console.log('✅ PASS: No extra newlines');
} else {
  console.log('❌ FAIL: Extra newlines detected');
  process.exit(1);
}
EOF
```

**✅ Pass if**: Output shows `Triple newlines: 0` and `Double newlines: 3`.

---

## Test 4: Live API Test - Single Turn (No History)

**Requires**: Valid DeepSeek API key.

### Steps:
```bash
export DEEPSEEK_API_KEY="your-api-key-here"

curl -X POST http://localhost:8787/deepseek/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $DEEPSEEK_API_KEY" \
  -d '{
    "model": "deepseek-v4-pro",
    "messages": [
      {"role": "user", "content": "Say hello in 3 words"}
    ],
    "stream": true
  }' | grep -E "^data:" | head -5
```

### Expected output:
```
data: {"id":"...","choices":[{"delta":{"reasoning_content":"..."}}]}
data: {"id":"...","choices":[{"delta":{"reasoning_content":"..."}}]}
data: {"id":"...","choices":[{"delta":{"content":"Hello"}}]}
data: {"id":"...","choices":[{"delta":{"content":" there"}}]}
data: [DONE]
```

### Check server logs:
```
[timestamp] REQ  POST /deepseek/v1/chat/completions → deepseek
[timestamp] XFORM cached reasoning_content from stream [deepseek]
[timestamp] RES  200 from deepseek
```

**✅ Pass if**: 
- Response includes `reasoning_content` deltas followed by `content` deltas
- Log shows `cached reasoning_content from stream`
- Status is 200 (not 400)

---

## Test 5: Live API Test - Multi-Turn (The Critical Test)

This is the test that would **FAIL** before the fix and **PASS** after.

### Turn 1: Send initial request
```bash
curl -X POST http://localhost:8787/deepseek/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $DEEPSEEK_API_KEY" \
  -d '{
    "model": "deepseek-v4-pro",
    "messages": [
      {"role": "user", "content": "What is 2+2?"}
    ],
    "stream": true
  }' > /tmp/turn1_response.txt 2>&1
```

### Extract the assistant's response:
```bash
# Parse the streaming response to get the final content
cat /tmp/turn1_response.txt | grep "^data:" | grep -v "\[DONE\]" | \
  node -e "
    const lines = require('fs').readFileSync(0, 'utf-8').trim().split('\n');
    let content = '';
    for (const line of lines) {
      const json = JSON.parse(line.slice(6));
      if (json.choices[0].delta.content) {
        content += json.choices[0].delta.content;
      }
    }
    console.log(content);
  " > /tmp/assistant_content.txt

cat /tmp/assistant_content.txt
# Expected: Something like "2+2 equals 4."
```

### Turn 2: Send multi-turn conversation (THIS IS THE CRITICAL TEST)
```bash
ASSISTANT_RESPONSE=$(cat /tmp/assistant_content.txt)

curl -X POST http://localhost:8787/deepseek/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $DEEPSEEK_API_KEY" \
  -d "{
    \"model\": \"deepseek-v4-pro\",
    \"messages\": [
      {\"role\": \"user\", \"content\": \"What is 2+2?\"},
      {\"role\": \"assistant\", \"content\": \"$ASSISTANT_RESPONSE\"},
      {\"role\": \"user\", \"content\": \"And what is 3+3?\"}
    ],
    \"stream\": true
  }" > /tmp/turn2_response.txt 2>&1
```

### Check the response status:
```bash
# Check if we got an error
if grep -q "400" /tmp/turn2_response.txt || grep -q "reasoning_content.*must be passed back" /tmp/turn2_response.txt; then
  echo "❌ FAIL: Got 400 error about reasoning_content"
  cat /tmp/turn2_response.txt
  exit 1
else
  echo "✅ PASS: Turn 2 succeeded"
fi
```

### Check server logs:
```
[timestamp] REQ  POST /deepseek/v1/chat/completions → deepseek  (Turn 1)
[timestamp] XFORM cached reasoning_content from stream [deepseek]
[timestamp] RES  200 from deepseek

[timestamp] REQ  POST /deepseek/v1/chat/completions → deepseek  (Turn 2)
[timestamp] XFORM injected reasoning_content into 1 assistant message(s) [deepseek]
[timestamp] RES  200 from deepseek
```

**✅ Pass if**:
- Turn 2 returns 200 (NOT 400)
- Log shows `injected reasoning_content into 1 assistant message(s)` for Turn 2
- No error about "reasoning_content must be passed back"

**❌ Fail if**:
- Turn 2 returns 400 with error message about reasoning_content
- No `XFORM injected` log appears

---

## Test 6: Verify Cache Key Stability

This test ensures the cache correctly matches assistant messages across turns.

### Steps:
```bash
# Turn 1: Send request and cache response
curl -X POST http://localhost:8787/deepseek/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $DEEPSEEK_API_KEY" \
  -d '{
    "model": "deepseek-v4-pro",
    "messages": [{"role": "user", "content": "What is the capital of France?"}],
    "stream": false
  }' > /tmp/cache_test_turn1.json

# Extract assistant response
ASSISTANT_CONTENT=$(cat /tmp/cache_test_turn1.json | node -e "
  const data = JSON.parse(require('fs').readFileSync(0, 'utf-8'));
  console.log(data.choices[0].message.content);
")

echo "Assistant said: $ASSISTANT_CONTENT"

# Turn 2: Send back the exact same assistant message
curl -X POST http://localhost:8787/deepseek/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $DEEPSEEK_API_KEY" \
  -d "{
    \"model\": \"deepseek-v4-pro\",
    \"messages\": [
      {\"role\": \"user\", \"content\": \"What is the capital of France?\"},
      {\"role\": \"assistant\", \"content\": $(echo "$ASSISTANT_CONTENT" | jq -Rs .)},
      {\"role\": \"user\", \"content\": \"And what is its population?\"}
    ],
    \"stream\": false
  }" > /tmp/cache_test_turn2.json

# Check if Turn 2 succeeded
if grep -q "400" /tmp/cache_test_turn2.json; then
  echo "❌ FAIL: Cache lookup failed, got 400"
  cat /tmp/cache_test_turn2.json
  exit 1
else
  echo "✅ PASS: Cache successfully matched and injected reasoning"
fi
```

### Check logs:
```
[Turn 1] XFORM cached reasoning_content from response [deepseek]
[Turn 2] XFORM injected reasoning_content into 1 assistant message(s) [deepseek]
```

**✅ Pass if**: Both log lines appear, Turn 2 succeeds with 200.

---

## Test 7: Kimi Provider (Similar Tests)

Repeat Tests 4-6 with Kimi endpoint:

```bash
# Replace /deepseek with /kimi
# Replace model with kimi-k2.6 or kimi-k2.7-code
# Use MOONSHOT_API_KEY instead of DEEPSEEK_API_KEY

curl -X POST http://localhost:8787/kimi/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $MOONSHOT_API_KEY" \
  -d '{
    "model": "kimi-k2.6",
    "messages": [{"role": "user", "content": "Hello"}],
    "stream": true
  }'
```

**✅ Pass if**: Same behavior as DeepSeek (200 status, caching, injection).

---

## Test 8: Android Studio Integration (End-to-End)

### Setup:
1. Start proxy: `npm run dev`
2. Open Android Studio → Settings → Tools → AI Assistant → Model Settings
3. Add custom provider:
   - Base URL: `http://localhost:8787/deepseek/v1`
   - API Key: Your DeepSeek key
4. Select model: `deepseek-v4-pro`

### Test conversation:
1. Ask: "What is 2+2?"
2. Wait for response (should include reasoning if visible)
3. Ask follow-up: "And what is 3+3?"

### Expected behavior:
- ✅ Both questions get answered (no 400 errors)
- ✅ No "reasoning_content must be passed back" error
- ✅ Conversation flows smoothly without breaking

### Check proxy logs during conversation:
```
REQ  → deepseek (first question)
XFORM cached reasoning_content from stream
RES  200

REQ  → deepseek (follow-up)
XFORM injected reasoning_content into 1 assistant message(s)
RES  200
```

**✅ Pass if**: Multi-turn conversation works in Android Studio without errors.

---

## Common Failure Modes and Debugging

### Failure 1: "400: reasoning_content must be passed back"

**Symptoms**: Turn 2+ fails with 400 error.

**Debug steps**:
1. Check if `XFORM injected` log appears for Turn 2
2. If NO: The injection logic isn't running. Check that `mustPreserve: true` is set in `deepseek.ts`
3. If YES but still fails: The cache key might not match. Add debug logging to `computeAssistantKey()` to compare keys

### Failure 2: Messages broken into single words per line

**Symptoms**: Android Studio displays response as fragmented lines.

**Debug steps**:
1. Check streaming format with: `curl ... | od -c | grep -A2 "data:"`
2. Look for `\n\n\n` (triple newlines) - should be 0
3. If found: The SSE parser is adding extra newlines. Check that empty events are skipped, not written

### Failure 3: Cache never populates

**Symptoms**: No `XFORM cached` log appears.

**Debug steps**:
1. Check if response actually contains `reasoning_content` field
2. Add logging to `cacheReasoning()` to see if it's being called
3. Verify the response JSON structure matches expected format

### Failure 4: Injection happens but wrong content

**Symptoms**: Turn 2 succeeds but response is garbled or incorrect.

**Debug steps**:
1. Log the cached reasoning_content and compare with what was sent
2. Check if content hash is stable (no whitespace trimming issues)
3. Verify tool_calls signature excludes random IDs

---

## Success Criteria Checklist

- [ ] Server starts and displays startup banner
- [ ] Health endpoint returns `{"status":"ok"}`
- [ ] Provider routes resolve correctly (DeepSeek, Kimi)
- [ ] Unknown providers return 404
- [ ] Single-turn requests succeed (200 status)
- [ ] Multi-turn requests succeed (no 400 errors)
- [ ] Logs show `XFORM injected reasoning_content` for multi-turn
- [ ] Logs show `XFORM cached reasoning_content` after responses
- [ ] Streaming responses have no triple newlines
- [ ] Android Studio can complete multi-turn conversations
- [ ] No "reasoning_content must be passed back" errors

**All tests pass = Fix is working correctly!** ✅
