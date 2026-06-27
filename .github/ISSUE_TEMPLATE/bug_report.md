---
name: Bug Report
about: Report a bug or unexpected behavior
title: '[BUG] '
labels: bug
assignees: ''
---

## Description

A clear description of what the bug is.

## Environment

- **mindrelay version**: 
- **Node.js version**: (`node --version`)
- **IDE**: (Android Studio / IntelliJ / other)
- **IDE version**: 
- **Provider**: (DeepSeek / Kimi / other)
- **Model**: (e.g., deepseek-v4-pro, kimi-k2.6)
- **OS**: (macOS / Windows / Linux)

## Steps to Reproduce

1. Start the proxy with `npm run dev`
2. Configure IDE with base URL `http://localhost:8787/...`
3. ...

## Expected Behavior

What you expected to happen.

## Actual Behavior

What actually happened.

## Proxy Logs

Full log output from server start to the error:

```
Paste logs here
```

## Request/Response Details

If possible, include the request that triggers the error (redact your API key):

```json
{
  "model": "...",
  "messages": [...]
}
```

## Additional Context

Any other context about the problem.
