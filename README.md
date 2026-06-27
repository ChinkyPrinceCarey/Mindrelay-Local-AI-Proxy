# mindrelay

Local multi-provider AI proxy that fixes reasoning/thinking mode incompatibilities between LLM APIs and IDE AI assistants like JetBrains Android Studio.

## The Problem

IDE AI assistants (Android Studio, IntelliJ, etc.) support providers like DeepSeek and Moonshot Kimi, but frequently fail with:

> `400: The reasoning_content in the thinking mode must be passed back to the API`

The IDE strips provider-specific reasoning fields (`reasoning_content`) from assistant messages in multi-turn conversations. The provider then rejects subsequent requests because thinking mode requires these fields to be preserved across turns.

## The Solution

mindrelay sits between your IDE and the LLM provider, transparently:

- **Injects** `reasoning_content` into assistant messages that are missing it
- **Caches** reasoning fields from every response (streaming and non-streaming)
- **Normalizes** provider-specific thinking parameters (`thinking`, `reasoning_effort`, `keep`)
- **Preserves** SSE streaming format without breaking message display

```
IDE (Android Studio)  ──→  mindrelay  ──→  DeepSeek / Kimi / ...
                                ↓
                    - Injects reasoning_content into history
                    - Caches reasoning from responses
                    - Adds thinking params
                    - Preserves streaming format
```

## Quick Start

```bash
git clone https://github.com/yourusername/mindrelay.git
cd mindrelay
npm install
npm run dev
```

Configure your IDE:

| Provider       | Base URL                                      |
|----------------|-----------------------------------------------|
| DeepSeek       | `http://localhost:8787/deepseek/v1`           |
| Moonshot Kimi  | `http://localhost:8787/kimi/v1`               |

Use your provider's API key as-is. No configuration files needed.

## Supported Providers

| Provider      | Route      | Thinking Mode       | Models                                           |
|---------------|------------|---------------------|--------------------------------------------------|
| DeepSeek      | `/deepseek`| Enabled by default  | `deepseek-v4-pro`, `deepseek-v4-flash`           |
| Moonshot Kimi | `/kimi`    | Model-dependent     | `kimi-k2.7-code`, `kimi-k2.6`, `kimi-k2.5`      |

Adding a new provider requires implementing a single adapter class. See [Adding Providers](#adding-a-new-provider).

## Features

- **Reasoning preservation**: Caches `reasoning_content` from responses and injects it back into assistant messages on subsequent turns
- **Streaming support**: Full SSE parsing/re-emission with accumulated reasoning tracking across chunks
- **Provider-specific logic**: DeepSeek gets `thinking.type: "enabled"` + `reasoning_effort: "high"`; Kimi K2.7-code gets `thinking.keep: "all"` enforced
- **Zero config**: No API keys stored, no config files. IDE sends its key via `Authorization` header, proxy forwards it unchanged
- **Extensible**: Add providers by implementing a single adapter class
- **Production-quality**: Strongly typed, zero vulnerabilities, pinned dependencies, structured logging

## Architecture

```
src/
├── server.ts              # Express server + startup banner
├── types.ts               # TypeScript type definitions
├── config/
│   └── providers.ts       # Provider configs (URLs, routes, names)
├── providers/
│   ├── base.ts            # Abstract provider: reasoning cache, injection logic
│   ├── deepseek.ts         # DeepSeek adapter
│   ├── kimi.ts             # Moonshot/Kimi adapter
│   └── registry.ts         # URL → provider resolution
├── middleware/
│   ├── router.ts           # Express middleware: path → provider context
│   └── proxy.ts            # Request/response proxy: streaming + non-streaming
└── utils/
    ├── logger.ts           # Colored structured logging
    └── errors.ts           # Custom error hierarchy
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for detailed design documentation.

## Adding a New Provider

1. Add config in `src/config/providers.ts`:
```typescript
export const NEW_PROVIDER_CONFIG: ProviderConfig = {
  id: 'openai',
  name: 'OpenAI',
  routePrefix: '/openai',
  baseUrl: 'https://api.openai.com',
};
```

2. Create adapter in `src/providers/openai.ts`:
```typescript
import { BaseProvider } from './base.js';
import { OPENAI_CONFIG } from '../config/providers.js';

export class OpenAIProvider extends BaseProvider {
  constructor() { super(OPENAI_CONFIG); }

  transformRequest(body: ChatCompletionRequest): ChatCompletionRequest {
    const transformed = { ...body };
    this.injectReasoningIntoHistory(transformed.messages, true);
    return transformed;
  }

  transformResponse(body: ChatCompletionResponse, req: ChatCompletionRequest): ChatCompletionResponse {
    this.cacheFromNonStreamingResponse(body, req);
    return body;
  }

  transformStreamChunk(chunk: ChatCompletionChunk, req: ChatCompletionRequest): ChatCompletionChunk {
    return chunk;
  }

  getThinkingHeaders(): Record<string, string> { return {}; }
}
```

3. Register in `src/providers/registry.ts` constructor:
```typescript
this.register(new OpenAIProvider());
```

4. Add to `PROVIDERS` array in `src/config/providers.ts`.

That's it. The base class handles caching, injection, and streaming accumulation automatically.

## Development

```bash
npm run dev        # Hot reload with tsx
npm run build      # Compile TypeScript
npm run typecheck  # Type checking only
npm start          # Run compiled output
PORT=9090 npm run dev  # Custom port
```

## Testing

See [TESTING_GUIDE.md](TESTING_GUIDE.md) for comprehensive test procedures.

Quick smoke test:
```bash
# Health check
curl http://localhost:8787/health

# Route resolution (expect 401, not 404)
curl -X POST http://localhost:8787/deepseek/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer test-key" \
  -d '{"model":"deepseek-v4-pro","messages":[{"role":"user","content":"hello"}]}'
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — System design, data flow, caching strategy
- [Design Decisions](docs/DESIGN_DECISIONS.md) — Why we made specific choices, bugs we fixed, approaches we tried
- [Testing Guide](TESTING_GUIDE.md) — Step-by-step verification procedures
- [Contributing](CONTRIBUTING.md) — How to contribute to the project

## How It Fixes the Error

The `reasoning_content must be passed back` error occurs because:

1. Provider responds with `reasoning_content` in thinking mode
2. IDE stores the assistant message but **strips** `reasoning_content` (unknown field)
3. IDE sends the message history back in the next turn — without `reasoning_content`
4. Provider rejects with 400 because thinking mode requires the field

mindrelay fixes this by:

1. **Caching** `reasoning_content` from every response, keyed by SHA-256 hash of the assistant message's `content` + `tool_calls` signature
2. **Injecting** the cached reasoning back into any assistant message missing `reasoning_content` before forwarding to the provider
3. **Falling back** to empty string `""` when no cache exists (better than 400 error)

## Built With AI

This project was designed, implemented, debugged, and documented by **Qwen 3.7 Max** (`kilo/opencode-go/qwen3.7-max`), running via the [Kilo](https://kilo.ai) coding agent harness.

## License

MIT
