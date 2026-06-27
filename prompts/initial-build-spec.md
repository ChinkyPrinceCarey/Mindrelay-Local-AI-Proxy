# Build a Local Multi-Provider AI Proxy for Android Studio

I need you to design and implement a production-quality local middleware proxy that sits between **JetBrains Android Studio AI Assistant** and multiple LLM providers.

## Background

Android Studio supports providers like DeepSeek and Moonshot Kimi, but they frequently fail with errors similar to:

> `reasoning_content in the thinking mode must be passed back to the API`

The IDE appears to expect the provider-specific reasoning/thinking fields to be preserved across requests. Existing providers don't always behave in a way that Android Studio expects.

I found that a lightweight local proxy can solve this by intercepting requests/responses and translating them appropriately before forwarding them to the actual provider.

I want you to build that proxy.

---

# Primary Goal

Create a **Node.js-based local HTTP proxy** that:

* accepts requests from Android Studio
* determines the target provider from the request URL
* forwards requests to the correct upstream provider
* fixes all incompatibilities related to reasoning/thinking mode (including preserving and forwarding any required `reasoning_content` or equivalent fields)
* returns responses in the format Android Studio expects

The goal is **100% compatibility**, not maximum performance.

---

# Providers

Initially support:

* DeepSeek
* Moonshot Kimi

The architecture must make adding future providers simple.

For example, adding OpenAI, Anthropic, Gemini, Groq, OpenRouter, etc. should only require implementing another provider adapter.

---

# Routing

I want a single proxy server.

Example routes:

```
http://localhost:8787/deepseek/v1
http://localhost:8787/kimi/v1
```

Android Studio should simply use one of these as its Base URL.

The proxy should automatically determine which provider to use from the URL.

Example:

```
/deepseek/*
```

routes to DeepSeek.

```
/kimi/*
```

routes to Moonshot.

---

# Authentication

Android Studio should continue sending a normal API key.

The proxy should:

* accept the incoming Authorization header
* forward it unchanged to the upstream provider

No API keys should be hardcoded.

No configuration file should be required.

The IDE should only need:

* Base URL
* API Key

Nothing else.

---

# Thinking / Reasoning Compatibility

This is the most important requirement.

Implement proper handling of provider-specific reasoning/thinking behavior.

The proxy should:

* inspect requests
* inspect responses
* preserve reasoning fields
* preserve hidden thinking state if required
* inject or forward `reasoning_content` when Android Studio expects it
* translate provider-specific reasoning formats if necessary
* maintain compatibility across multi-turn conversations

Do **not** simply forward requests blindly.

The proxy exists specifically to normalize these incompatibilities.

---

# Architecture

Use a clean, extensible architecture.

Example:

```
src/

server.ts

providers/
    deepseek.ts
    kimi.ts
    provider.ts

middleware/

routes/

utils/

config/
```

Provider-specific logic should remain isolated.

The server should not contain provider-specific code.

---

# Technology Requirements

Use:

* Node.js
* TypeScript
* Express (or Fastify if better justified)

---

# Dependency Requirements

Use **strict version locking**.

Example:

Correct:

```
"express": "5.1.0"
```

Not acceptable:

```
"express": "^5.1.0"
```

or

```
"express": "~5.1.0"
```

Every dependency must be pinned to an exact version.

Choose package versions that are known to have **no currently known critical or high severity vulnerabilities**.

Avoid unnecessary dependencies.

Keep the dependency tree as small as possible.

---

# Code Quality

The project should be:

* modular
* readable
* documented
* production-quality
* strongly typed
* lint-friendly

No quick hacks.

No duplicated logic.

Use async/await consistently.

Handle all errors gracefully.

---

# Logging

Include minimal but useful logging.

For example:

```
Incoming request

Detected provider

Forwarding request

Provider response

Translation performed

Response returned
```

Do not log API keys.

Do not log sensitive request contents.

---

# Error Handling

Provide meaningful errors for:

* unknown provider
* invalid route
* upstream failures
* network failures
* malformed requests
* provider-specific errors

---

# Deliverables

Provide a complete project.

Include:

* full source code
* package.json
* tsconfig.json
* any required configuration
* README.md
* comments where helpful

The project should work immediately after installation.

---

# README Requirements

The README must explain:

## Installation

```
npm install
```

## Running

Development:

```
npm run dev
```

Production:

```
npm run build

npm start
```

---

# Startup Output

When the server starts, print something similar to:

```
=====================================

AI Multi-Provider Proxy Running

DeepSeek Base URL:

http://localhost:8787/deepseek/v1

Moonshot Kimi Base URL:

http://localhost:8787/kimi/v1

Configure Android Studio:

Base URL:
http://localhost:8787/deepseek/v1

API Key:
<your provider API key>

=====================================
```

This should make it immediately obvious what Base URL to copy into Android Studio.

---

# Testing

Include simple instructions to verify functionality using:

* curl
* Postman
* Android Studio

---

# Expectations

Do not produce a minimal proof-of-concept.

Instead, build a robust, extensible middleware that could realistically be used as a long-term solution.

If provider documentation must be researched to correctly support reasoning/thinking mode, do so and implement the behavior accurately rather than making assumptions.

Prioritize correctness, compatibility, maintainability, and reliability over performance.

---
# Build a Local Multi-Provider AI Proxy for Android Studio

I need you to design and implement a production-quality local middleware proxy that sits between **JetBrains Android Studio AI Assistant** and multiple LLM providers.

## Background

Android Studio supports providers like DeepSeek and Moonshot Kimi, but they frequently fail with errors similar to:

> `reasoning_content in the thinking mode must be passed back to the API`

The IDE appears to expect the provider-specific reasoning/thinking fields to be preserved across requests. Existing providers don't always behave in a way that Android Studio expects.

I found that a lightweight local proxy can solve this by intercepting requests/responses and translating them appropriately before forwarding them to the actual provider.

I want you to build that proxy.

---

# Primary Goal

Create a **Node.js-based local HTTP proxy** that:

* accepts requests from Android Studio
* determines the target provider from the request URL
* forwards requests to the correct upstream provider
* fixes all incompatibilities related to reasoning/thinking mode (including preserving and forwarding any required `reasoning_content` or equivalent fields)
* returns responses in the format Android Studio expects

The goal is **100% compatibility**, not maximum performance.

---

# Providers

Initially support:

* DeepSeek
* Moonshot Kimi

The architecture must make adding future providers simple.

For example, adding OpenAI, Anthropic, Gemini, Groq, OpenRouter, etc. should only require implementing another provider adapter.

---

# Routing

I want a single proxy server.

Example routes:

```
http://localhost:8787/deepseek/v1
http://localhost:8787/kimi/v1
```

Android Studio should simply use one of these as its Base URL.

The proxy should automatically determine which provider to use from the URL.

Example:

```
/deepseek/*
```

routes to DeepSeek.

```
/kimi/*
```

routes to Moonshot.

---

# Authentication

Android Studio should continue sending a normal API key.

The proxy should:

* accept the incoming Authorization header
* forward it unchanged to the upstream provider

No API keys should be hardcoded.

No configuration file should be required.

The IDE should only need:

* Base URL
* API Key

Nothing else.

---

# Thinking / Reasoning Compatibility

This is the most important requirement.

Implement proper handling of provider-specific reasoning/thinking behavior.

The proxy should:

* inspect requests
* inspect responses
* preserve reasoning fields
* preserve hidden thinking state if required
* inject or forward `reasoning_content` when Android Studio expects it
* translate provider-specific reasoning formats if necessary
* maintain compatibility across multi-turn conversations

Do **not** simply forward requests blindly.

The proxy exists specifically to normalize these incompatibilities.

---

# Architecture

Use a clean, extensible architecture.

Example:

```
src/

server.ts

providers/
    deepseek.ts
    kimi.ts
    provider.ts

middleware/

routes/

utils/

config/
```

Provider-specific logic should remain isolated.

The server should not contain provider-specific code.

---

# Technology Requirements

Use:

* Node.js
* TypeScript
* Express (or Fastify if better justified)

---

# Dependency Requirements

Use **strict version locking**.

Example:

Correct:

```
"express": "5.1.0"
```

Not acceptable:

```
"express": "^5.1.0"
```

or

```
"express": "~5.1.0"
```

Every dependency must be pinned to an exact version.

Choose package versions that are known to have **no currently known critical or high severity vulnerabilities**.

Avoid unnecessary dependencies.

Keep the dependency tree as small as possible.

---

# Code Quality

The project should be:

* modular
* readable
* documented
* production-quality
* strongly typed
* lint-friendly

No quick hacks.

No duplicated logic.

Use async/await consistently.

Handle all errors gracefully.

---

# Logging

Include minimal but useful logging.

For example:

```
Incoming request

Detected provider

Forwarding request

Provider response

Translation performed

Response returned
```

Do not log API keys.

Do not log sensitive request contents.

---

# Error Handling

Provide meaningful errors for:

* unknown provider
* invalid route
* upstream failures
* network failures
* malformed requests
* provider-specific errors

---

# Deliverables

Provide a complete project.

Include:

* full source code
* package.json
* tsconfig.json
* any required configuration
* README.md
* comments where helpful

The project should work immediately after installation.

---

# README Requirements

The README must explain:

## Installation

```
npm install
```

## Running

Development:

```
npm run dev
```

Production:

```
npm run build

npm start
```

---

# Startup Output

When the server starts, print something similar to:

```
=====================================

AI Multi-Provider Proxy Running

DeepSeek Base URL:

http://localhost:8787/deepseek/v1

Moonshot Kimi Base URL:

http://localhost:8787/kimi/v1

Configure Android Studio:

Base URL:
http://localhost:8787/deepseek/v1

API Key:
<your provider API key>

=====================================
```

This should make it immediately obvious what Base URL to copy into Android Studio.

---

# Testing

Include simple instructions to verify functionality using:

* curl
* Postman
* Android Studio

---

# Expectations

Do not produce a minimal proof-of-concept.

Instead, build a robust, extensible middleware that could realistically be used as a long-term solution.

If provider documentation must be researched to correctly support reasoning/thinking mode, do so and implement the behavior accurately rather than making assumptions.

Prioritize correctness, compatibility, maintainability, and reliability over performance.
