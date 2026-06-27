# AGENTS.md

Instructions for AI agents working on this codebase.

## Build Commands

```bash
npm run build       # Compile TypeScript → dist/
npm run typecheck   # Type check without emit (tsc --noEmit)
npm run dev         # Hot reload with tsx (tsx src/server.ts)
npm start           # Run compiled output (node dist/server.js)
```

**Always run `npm run typecheck` after making changes.** TypeScript strict mode is enabled with `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`, and `noFallthroughCasesInSwitch`.

## Project Structure

```
src/
├── server.ts              # Express app setup, route registration, startup banner
├── types.ts               # All shared TypeScript interfaces
├── config/
│   └── providers.ts       # ProviderConfig objects, SERVER_PORT, SERVER_HOST
├── providers/
│   ├── base.ts            # BaseProvider: reasoning cache (SHA-256 keyed), injection logic
│   ├── deepseek.ts         # DeepSeekProvider extends BaseProvider
│   ├── kimi.ts             # KimiProvider extends BaseProvider
│   └── registry.ts         # ProviderRegistry: URL path → provider resolution
├── middleware/
│   ├── router.ts           # resolveProvider middleware
│   └── proxy.ts            # proxyHandler: streaming (SSE) + non-streaming proxy
└── utils/
    ├── logger.ts           # logger object: info, warn, error, request, response, translation
    └── errors.ts           # ProxyError, UnknownProviderError, UpstreamError, MalformedRequestError
```

## Key Conventions

### Dependencies
- **Exact version pinning**: Every dependency in `package.json` must use exact versions (e.g., `"5.2.1"`, not `"^5.2.1"`)
- **Minimal dependencies**: Only `express` as runtime dependency. Avoid adding packages unless absolutely necessary.
- Run `npm audit` after adding any dependency. Zero vulnerabilities required.

### TypeScript
- Target: ES2022, Module: Node16
- Strict mode with all strict flags enabled
- Use `import type` for type-only imports
- Use `.js` extension in import paths (Node16 module resolution)
- No `any` types. Use `unknown` + type guards instead.

### Code Style
- Async/await consistently (no callbacks, no `.then()`)
- No comments unless explaining non-obvious logic
- Provider-specific logic stays in provider files, never in server.ts or proxy.ts
- Error handling: throw custom errors from `utils/errors.ts`, catch in Express error middleware

### Express 5 Routing
- Express 5 uses path-to-regexp v8+ syntax
- Named wildcards: `/:provider/*rest` (NOT `/:provider/*` which is invalid)
- Named params: `/:provider` (same as Express 4)
- No `(.*)` regex patterns — they are not supported

## Provider Adapter Pattern

All providers extend `BaseProvider` in `src/providers/base.ts`. The base class provides:

- `cacheReasoning(message, reasoning)` — Cache reasoning_content keyed by SHA-256 of content+tool_calls
- `lookupReasoning(message)` — Look up cached reasoning for an assistant message
- `injectReasoningIntoHistory(messages, mustPreserve)` — Scan messages array, inject cached reasoning or empty string
- `cacheFromNonStreamingResponse(response, request)` — Extract and cache reasoning from non-streaming response
- `cacheFromStream(content, reasoning, toolCalls)` — Cache reasoning accumulated from SSE stream

Provider adapters implement:
- `transformRequest(body)` — Modify request before sending upstream (inject reasoning, add thinking params)
- `transformResponse(body, request)` — Process response (cache reasoning)
- `transformStreamChunk(chunk, request)` — Process individual SSE chunks (usually passthrough)
- `getThinkingHeaders()` — Provider-specific headers

### Critical: mustPreserve Parameter

The `injectReasoningIntoHistory(messages, mustPreserve)` second parameter controls fallback behavior:
- `true`: If no cached reasoning found, inject `reasoning_content: ""` (empty string). Use this when the provider requires reasoning_content in all assistant messages (DeepSeek thinking defaults to enabled, Kimi K2.7-code always thinking).
- `false`: If no cached reasoning found, skip the message entirely. Only use if the provider does NOT require reasoning_content.

**Both DeepSeek and Kimi use `mustPreserve: true`.** This was a critical bug fix — DeepSeek's thinking mode defaults to enabled, so every assistant message must have `reasoning_content`.

## Reasoning Cache Design

The cache is per-provider-instance, in-memory, with:
- **Key**: SHA-256 hash of `content + "|||" + toolCallsSignature`
- **Tool calls signature**: `function.name:function.arguments` joined by `|` (excludes random `tc.id`)
- **TTL**: 30 minutes
- **Max entries**: 50,000 (LRU eviction by oldest timestamp)

The key is based on the assistant message's own content (not conversation context). This is because:
- Android Studio preserves `content` and `tool_calls` but strips `reasoning_content`
- The cache must match when looking up by the message Android Studio sends back
- Conversation-context-based keys fail because the messages array changes between turns

## Streaming Handler

The SSE streaming handler in `src/middleware/proxy.ts`:
1. Splits upstream response on `\n\n` (SSE event boundary, NOT single `\n`)
2. Parses each event's `data:` lines
3. Accumulates `reasoning_content`, `content`, and `tool_calls` across all chunks
4. On `data: [DONE]`, calls `provider.cacheFromStream()` with accumulated values
5. Re-emits each chunk as `data: {json}\n\n`

**Critical**: Split on `\n\n`, not `\n`. Splitting on `\n` and writing empty lines back creates triple newlines (`\n\n\n`) which breaks Android Studio's message display (each chunk appears as a separate paragraph).

## Common Pitfalls

1. **Don't modify message objects in-place** when injecting reasoning. Use `{ ...msg, reasoning_content: cached }` to create new objects.
2. **Don't include tool call IDs in cache keys** — they are random UUIDs that change between cache-write and cache-read.
3. **Don't strip unknown fields from request bodies** — Express's `json()` middleware preserves all fields, and `JSON.stringify()` serializes them all. The proxy should be as transparent as possible.
4. **Don't force-add thinking params if the client already sent them** — check `if (!transformed.thinking)` before setting defaults.
5. **Don't use Express 4 wildcard syntax** (`/:provider/*`) — Express 5 requires `/:provider/*rest`.

## Adding a New Provider

1. Add `ProviderConfig` in `src/config/providers.ts` and add to `PROVIDERS` array
2. Create provider class in `src/providers/` extending `BaseProvider`
3. Register in `src/providers/registry.ts` constructor
4. Implement `transformRequest`, `transformResponse`, `transformStreamChunk`, `getThinkingHeaders`
5. Set `mustPreserve: true` in `injectReasoningIntoHistory` if the provider's thinking mode defaults to enabled
6. Run `npm run typecheck` to verify
