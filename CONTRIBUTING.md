# Contributing to mindrelay

Thanks for your interest in contributing! This document covers everything you need to know.

## Development Setup

```bash
git clone https://github.com/yourusername/mindrelay.git
cd mindrelay
npm install
npm run dev
```

Requires Node.js 22+.

## Project Structure

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for a detailed overview.

```
src/
├── server.ts               # Express app, route registration, startup banner
├── types.ts                # All TypeScript interfaces
├── config/providers.ts     # Provider configs
├── providers/
│   ├── base.ts             # BaseProvider: cache, injection, abstract methods
│   ├── deepseek.ts         # DeepSeek adapter
│   ├── kimi.ts             # Kimi adapter
│   └── registry.ts         # URL → provider resolution
├── middleware/
│   ├── router.ts           # resolveProvider middleware
│   └── proxy.ts            # Streaming + non-streaming proxy handler
└── utils/
    ├── logger.ts           # Structured logging
    └── errors.ts           # Custom error classes
```

## Code Standards

### TypeScript
- **Strict mode** with `noUnusedLocals`, `noUnusedParameters`, `noImplicitReturns`
- Use `import type` for type-only imports
- `.js` extensions in import paths (Node16 module resolution)
- No `any` — use `unknown` with type guards

### Style
- Async/await only (no callbacks, no `.then()`)
- No comments unless explaining non-obvious logic
- Provider-specific logic stays in provider files
- Throw custom errors from `utils/errors.ts`

### Dependencies
- **Exact versions only**: `"5.2.1"`, never `"^5.2.1"`
- **Minimal**: Only `express` as runtime dependency
- Run `npm audit` — zero vulnerabilities required

## Adding a New Provider

The most common contribution. See [AGENTS.md](AGENTS.md) for the full pattern, but in short:

1. Add `ProviderConfig` in `src/config/providers.ts`
2. Create `src/providers/yourprovider.ts` extending `BaseProvider`
3. Implement `transformRequest`, `transformResponse`, `transformStreamChunk`, `getThinkingHeaders`
4. Register in `src/providers/registry.ts`
5. Run `npm run typecheck`

## Testing Your Changes

### Quick Verification
```bash
npm run typecheck          # Must pass
npm audit                  # Must show 0 vulnerabilities
npm run build              # Must compile

# Start and test
npm start

# Health check
curl http://localhost:8787/health

# Route resolution (expect 401, not 404)
curl -X POST http://localhost:8787/deepseek/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer test-key" \
  -d '{"model":"deepseek-v4-pro","messages":[{"role":"user","content":"hello"}]}'
```

### Comprehensive Testing
See [TESTING_GUIDE.md](TESTING_GUIDE.md) for the full 8-test verification suite.

## Pull Request Process

1. Fork the repo and create a feature branch
2. Make your changes
3. Run `npm run typecheck` and `npm audit`
4. Test with the commands above
5. Submit a PR with a clear description of what changed and why

### PR Checklist
- [ ] `npm run typecheck` passes
- [ ] `npm audit` shows 0 vulnerabilities
- [ ] `npm run build` compiles without errors
- [ ] New providers include all 4 abstract method implementations
- [ ] No `any` types introduced
- [ ] No `^` or `~` in dependency versions

## Reporting Bugs

Use the [bug report template](https://github.com/yourusername/mindrelay/issues/new?template=bug_report.md). Include:
- Proxy logs (full output from server start to error)
- The IDE you're using and its version
- The provider and model you're using
- Steps to reproduce

## Feature Requests

Use the [feature request template](https://github.com/yourusername/mindrelay/issues/new?template=feature_request.md).

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
