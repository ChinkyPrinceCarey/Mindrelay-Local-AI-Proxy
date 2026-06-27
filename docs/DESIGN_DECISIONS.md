# Design Decisions

This document explains the reasoning behind key technical decisions, bugs encountered during development, and approaches that were tried and discarded.

## Technology Choices

### Express 5 over Fastify

**Decision**: Express 5.2.1

**Rationale**:
- Most widely known Node.js HTTP framework
- Express 5 was needed for proper path-to-regexp v8+ routing (`:provider/*rest`)
- Sufficient for proxy use case (no need for Fastify's schema validation overhead)
- Familiar to most contributors

**Trade-off**: Express 5 is relatively new. The wildcard syntax changed from Express 4 (`/:provider/*`) to Express 5 (`/:provider/*rest`), which caused an initial runtime error.

### Node.js Built-in Fetch

**Decision**: Use global `fetch()` (Node 22+) instead of `node-fetch` or `axios`

**Rationale**:
- Zero additional dependencies
- Supports streaming via `ReadableStream`
- Standard Web API (same interface in browsers)

### TypeScript with Node16 Module Resolution

**Decision**: `"module": "Node16"`, `"moduleResolution": "Node16"`

**Rationale**:
- Required for proper ESM support with `.js` extensions in imports
- Strict mode catches common errors at compile time
- `noUnusedLocals` and `noUnusedParameters` keep the codebase clean

### Exact Dependency Pinning

**Decision**: All dependencies use exact versions (e.g., `"5.2.1"` not `"^5.2.1"`)

**Rationale**:
- Reproducible builds across environments
- No surprise breaking changes from semver ranges
- Security: audit results are deterministic

## Bug Fixes and Debugging Journeys

### Bug #1: "reasoning_content must be passed back to the API" (400 Error)

**Symptom**: Every second request in a multi-turn conversation fails with:
```
400: The reasoning_content in the thinking mode must be passed back to the API
```

**Root Cause Analysis**:

The error occurs in this flow:
```
Turn 1: IDE → proxy → DeepSeek (200 OK, response has reasoning_content)
Turn 2: IDE → proxy → DeepSeek (400 ERROR)
```

Android Studio stores the assistant's Turn 1 response in its message history but **strips** the `reasoning_content` field (it doesn't recognize it). On Turn 2, it sends back the history without `reasoning_content`. DeepSeek's thinking mode requires this field to be preserved.

**Initial Approach (Failed)**:

First attempt used conversation-context-based cache keys:
```typescript
// Key = messageCount + lastUserMessage
getConversationKey(messages) {
  const lastUser = messages.filter(m => m.role === 'user').pop();
  return `${messages.length}:${lastUser.content}`;
}
```

This failed because:
- Turn 1 cache write: key = `"1:hello"` (1 message)
- Turn 2 cache read: key = `"3:next_question"` (3 messages, different last user message)
- Keys **never match** between write and read

**Fix**:

Changed cache key to hash of the assistant message's own content:
```typescript
computeAssistantKey(message) {
  const content = typeof message.content === 'string' 
    ? message.content 
    : JSON.stringify(message.content);
  const toolCallsSig = message.tool_calls
    ?.map(tc => `${tc.function.name}:${tc.function.arguments}`)
    .join('|') ?? '';
  return sha256(`${content}|||${toolCallsSig}`);
}
```

This works because:
- Android Studio preserves `content` and `tool_calls` verbatim
- Only `reasoning_content` is stripped
- Hash of preserved fields is stable across turns

### Bug #2: mustPreserve Flag

**Symptom**: Even after fixing the cache key, the 400 error persisted on some turns.

**Root Cause**:

The DeepSeek provider adapter had:
```typescript
this.injectReasoningIntoHistory(transformed.messages, false);
//                                                   ^^^^^ wrong!
```

With `mustPreserve: false`, the injection logic only injects when the cache has a match. On cache miss (first encounter of an assistant message), it does nothing. The request goes upstream with `reasoning_content` still missing.

DeepSeek's thinking mode **defaults to enabled**, meaning every assistant message needs `reasoning_content` — not just those with cached values.

**Fix**:
```typescript
this.injectReasoningIntoHistory(transformed.messages, true);
//                                                   ^^^^ always preserve
```

With `mustPreserve: true`, cache misses get `reasoning_content: ""` (empty string). DeepSeek accepts empty reasoning for non-tool-call turns (it ignores them). For tool-call turns, the cache should have the real reasoning from the previous response.

### Bug #3: Tool Call IDs in Cache Keys

**Symptom**: Cache hits worked for text-only responses but failed when tool calls were involved.

**Root Cause**:

Cache key included `tc.id` (tool call ID):
```typescript
toolCallsSig = message.tool_calls
  .map(tc => `${tc.id}:${tc.function.name}:${tc.function.arguments}`)
  //          ^^^^^^^^ random UUID
  .join('|');
```

Tool call IDs are random UUIDs. If the ID changes between cache-write and cache-read (different UUID format, truncation, etc.), the hash doesn't match.

**Fix**: Exclude IDs from the signature:
```typescript
toolCallsSig = message.tool_calls
  .map(tc => `${tc.function.name}:${tc.function.arguments}`)
  .join('|');
```

Function name and arguments are deterministic and sufficient for matching.

### Bug #4: SSE Stream Fragmentation

**Symptom**: Android Studio displayed streaming responses as fragmented text — one or two words per line in the middle of messages.

**Root Cause**:

The streaming handler split on `\n` (single newline) and wrote empty lines back:
```typescript
const lines = buffer.split('\n');
for (const line of lines) {
  if (!trimmed) {
    res.write(line + '\n');  // ← Writes extra \n
    continue;
  }
  res.write(`data: ${JSON.stringify(chunk)}\n\n`);
}
```

Upstream SSE: `data: {...}\n\ndata: {...}\n\n`

After split on `\n`: `["data: {...}", "", "data: {...}", ""]`

Output: `data: {...}\n\n` + `\n` + `data: {...}\n\n` + `\n`

The extra `\n` after each `\n\n` creates `\n\n\n`, which Android Studio's SSE parser interprets as an empty event → paragraph break → message fragmentation.

**Fix**: Split on `\n\n` (proper SSE event boundary), skip empty events:
```typescript
const events = buffer.split('\n\n');
for (const event of events) {
  const trimmed = event.trim();
  if (!trimmed) continue;  // ← Skip, don't write back
  
  // Parse and re-emit with clean \n\n
  res.write(`data: ${JSON.stringify(chunk)}\n\n`);
}
```

Verified: zero `\n\n\n` occurrences in output.

### Bug #5: Express 5 Wildcard Syntax

**Symptom**: Server crashed on startup with `PathError: Missing parameter name at index 12: /:provider/*`

**Root Cause**: Express 5 uses path-to-regexp v8+ which requires named wildcards.

**Fix**: Changed from `/:provider/*` (Express 4) to `/:provider/*rest` (Express 5).

## Approaches Considered and Rejected

### Approach: Full Request Body Passthrough

**Considered**: Treat the request body as an opaque blob, only modify URL and headers.

**Rejected**: We need to inject `reasoning_content` into assistant messages, which requires parsing the body. Full passthrough would mean no reasoning injection → no fix for the core problem.

**Compromise**: Parse body with `express.json()` (preserves all fields), modify only what's needed, re-serialize with `JSON.stringify()` (preserves all fields including unknown ones).

### Approach: Persistent Cache (Redis/SQLite)

**Considered**: Use a database for reasoning cache to survive server restarts.

**Rejected**:
- Adds a dependency (violates minimal dependency principle)
- Reasoning content is session-scoped (30min TTL is sufficient)
- In-memory cache is faster and simpler
- If the server restarts, the IDE will start a new conversation anyway

### Approach: Disable Thinking Mode When Reasoning Missing

**Considered**: If assistant messages lack `reasoning_content` and no cache exists, disable thinking mode (`thinking.type: "disabled"`) to avoid the 400 error.

**Rejected**:
- Changes model behavior (no reasoning = lower quality responses)
- DeepSeek's thinking defaults to enabled — disabling it is a behavioral change the user didn't request
- Empty string fallback works for the common case (non-tool-call turns)

### Approach: Conversation-ID-Based Cache

**Considered**: Use a session/conversation ID from the request headers to scope the cache.

**Rejected**:
- Android Studio doesn't send a stable conversation ID
- The proxy would need to generate and track sessions
- Content-hash keys are simpler and more reliable

## Testing Philosophy

### Iterative Verification

The development process followed this pattern:
1. **Implement** the fix based on understanding the API docs
2. **Test without API key** — verify injection logic via log output (`XFORM injected reasoning_content`)
3. **Test with API key** — verify 200 status instead of 400
4. **Test multi-turn** — verify cache population on Turn 1, injection on Turn 2
5. **Test streaming** — verify SSE format, no fragmentation, proper accumulation
6. **Check edge cases** — tool calls, empty content, very long conversations

### Log-Driven Debugging

Server logs are the primary debugging tool:
- `REQ` — incoming request with provider resolution
- `XFORM` — transformation actions (injection, caching)
- `RES` — upstream response status and latency
- `ERROR` — failures with context

When investigating issues, the sequence of `REQ` → `XFORM` → `RES` logs reveals exactly where the problem occurs.

## Future Considerations

### Potential Enhancements

1. **Streaming request body**: Currently buffers the full request before forwarding. For very large contexts, streaming the request body could reduce latency.

2. **Reasoning compression**: For long conversations, cached reasoning content could be compressed to reduce memory usage.

3. **Provider health checks**: Periodic pings to upstream providers to detect outages before IDE requests fail.

4. **Metrics endpoint**: `/metrics` with Prometheus-compatible stats (request count, cache hit rate, latency percentiles).

5. **Configurable thinking defaults**: Allow per-provider thinking mode configuration via environment variables.

6. **WebSocket support**: Some providers may offer WebSocket streaming in the future.

7. **Anthropic/Gemini adapters**: These providers have different reasoning formats (`thinking` blocks, `thought` signatures).

### Known Limitations

- **Cache is in-memory only**: Lost on server restart. Acceptable because IDE conversations are session-scoped.
- **No request deduplication**: Rapid identical requests are forwarded independently.
- **No response caching**: Each request hits the upstream provider. Response caching would save costs but adds complexity (cache invalidation, streaming responses).
- **Single-instance**: No clustering or load balancing. Designed for local single-user use.
