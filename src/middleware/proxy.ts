import type { Request, Response } from 'express';
import { registry } from '../providers/registry.js';
import type {
  RequestContext,
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatCompletionChunk,
  ToolCall,
} from '../types.js';
import { logger } from '../utils/logger.js';
import { UpstreamError, MalformedRequestError } from '../utils/errors.js';
import { logRequest, createRequestId } from '../utils/requestLogger.js';

type ContextRequest = Request & { providerContext: RequestContext };

export async function proxyHandler(req: ContextRequest, res: Response): Promise<void> {
  const startTime = Date.now();
  const { providerContext } = req;
  const provider = registry.getProvider(providerContext.providerId);
  const requestId = createRequestId();

  if (!provider) {
    throw new UpstreamError('Provider not found in registry', 500, providerContext.providerId);
  }

  if (req.method !== 'POST' && req.method !== 'GET') {
    throw new MalformedRequestError(`Unsupported HTTP method: ${req.method}`);
  }

  if (req.method === 'GET') {
    await forwardGetRequest(req, res, providerContext, startTime);
    return;
  }

  const body = req.body as ChatCompletionRequest | undefined;
  if (!body) {
    throw new MalformedRequestError('Request body is empty');
  }

  const isChatCompletion = req.path.includes('/chat/completions');

  if (!isChatCompletion) {
    await forwardPassthroughRequest(req, res, providerContext, startTime);
    return;
  }

  logger.request(req.method, req.path, providerContext.providerId);

  logRequest({
    timestamp: new Date().toISOString(),
    requestId,
    provider: providerContext.providerId,
    phase: 'incoming',
    data: body,
    metadata: {
      model: body.model,
      messageCount: body.messages?.length,
      stream: body.stream,
      hasThinking: !!body.thinking,
    },
  });

  const transformedBody = provider.transformRequest(body);

  logRequest({
    timestamp: new Date().toISOString(),
    requestId,
    provider: providerContext.providerId,
    phase: 'transformed',
    data: transformedBody,
    metadata: {
      model: transformedBody.model,
      messageCount: transformedBody.messages?.length,
      stream: transformedBody.stream,
      hasThinking: !!transformedBody.thinking,
      thinking: transformedBody.thinking,
    },
  });

  const isStreaming = transformedBody.stream === true;

  if (isStreaming) {
    await handleStreamingRequest(req, res, providerContext, transformedBody, startTime, requestId);
  } else {
    await handleNonStreamingRequest(req, res, providerContext, transformedBody, startTime, requestId);
  }
}

async function forwardGetRequest(
  req: ContextRequest,
  res: Response,
  ctx: RequestContext,
  startTime: number
): Promise<void> {
  const headers = buildForwardHeaders(req);

  const upstreamRes = await fetch(ctx.upstreamUrl, {
    method: 'GET',
    headers,
  });

  const body = await upstreamRes.text();
  res.status(upstreamRes.status);
  setResponseHeaders(res, upstreamRes);
  res.send(body);

  logger.response(upstreamRes.status, ctx.providerId, Date.now() - startTime);
}

async function forwardPassthroughRequest(
  req: ContextRequest,
  res: Response,
  ctx: RequestContext,
  startTime: number
): Promise<void> {
  const headers = buildForwardHeaders(req);
  headers['Content-Type'] = 'application/json';

  const upstreamRes = await fetch(ctx.upstreamUrl, {
    method: req.method,
    headers,
    body: JSON.stringify(req.body),
  });

  const body = await upstreamRes.text();
  res.status(upstreamRes.status);
  setResponseHeaders(res, upstreamRes);
  res.send(body);

  logger.response(upstreamRes.status, ctx.providerId, Date.now() - startTime);
}

async function handleNonStreamingRequest(
  req: ContextRequest,
  res: Response,
  ctx: RequestContext,
  transformedBody: ChatCompletionRequest,
  startTime: number,
  requestId: string
): Promise<void> {
  const provider = registry.getProvider(ctx.providerId)!;
  const headers = buildForwardHeaders(req);
  headers['Content-Type'] = 'application/json';

  const upstreamRes = await fetch(ctx.upstreamUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(transformedBody),
  });

  if (!upstreamRes.ok) {
    const errorBody = await upstreamRes.text();
    
    logRequest({
      timestamp: new Date().toISOString(),
      requestId,
      provider: ctx.providerId,
      phase: 'error',
      data: { status: upstreamRes.status, body: errorBody },
      metadata: { upstreamUrl: ctx.upstreamUrl },
    });

    res.status(upstreamRes.status);
    setResponseHeaders(res, upstreamRes);
    res.send(errorBody);
    logger.response(upstreamRes.status, ctx.providerId, Date.now() - startTime);
    return;
  }

  const rawResponse = await upstreamRes.json() as ChatCompletionResponse;

  logRequest({
    timestamp: new Date().toISOString(),
    requestId,
    provider: ctx.providerId,
    phase: 'upstream_response',
    data: rawResponse,
    metadata: {
      status: upstreamRes.status,
      choices: rawResponse.choices?.length,
      usage: rawResponse.usage,
    },
  });

  const transformedResponse = provider.transformResponse(rawResponse, transformedBody);

  res.status(200);
  res.setHeader('Content-Type', 'application/json');
  res.json(transformedResponse);

  logger.response(200, ctx.providerId, Date.now() - startTime);
}

async function handleStreamingRequest(
  req: ContextRequest,
  res: Response,
  ctx: RequestContext,
  transformedBody: ChatCompletionRequest,
  startTime: number,
  requestId: string
): Promise<void> {
  const provider = registry.getProvider(ctx.providerId)!;
  const headers = buildForwardHeaders(req);
  headers['Content-Type'] = 'application/json';

  const upstreamRes = await fetch(ctx.upstreamUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify(transformedBody),
  });

  if (!upstreamRes.ok) {
    const errorBody = await upstreamRes.text();
    
    logRequest({
      timestamp: new Date().toISOString(),
      requestId,
      provider: ctx.providerId,
      phase: 'error',
      data: { status: upstreamRes.status, body: errorBody },
      metadata: { upstreamUrl: ctx.upstreamUrl },
    });

    res.status(upstreamRes.status);
    setResponseHeaders(res, upstreamRes);
    res.send(errorBody);
    logger.response(upstreamRes.status, ctx.providerId, Date.now() - startTime);
    return;
  }

  if (!upstreamRes.body) {
    throw new UpstreamError('Upstream response has no body', upstreamRes.status, ctx.providerId);
  }

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  let accumulatedReasoning = '';
  let accumulatedContent = '';
  const toolCallsMap = new Map<number, ToolCall>();
  let chunkCount = 0;
  let firstChunk: ChatCompletionChunk | null = null;
  let lastChunk: ChatCompletionChunk | null = null;

  const reader = upstreamRes.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';

      for (const event of events) {
        const trimmedEvent = event.trim();
        if (!trimmedEvent || trimmedEvent.startsWith(':')) {
          continue;
        }

        if (trimmedEvent === 'data: [DONE]') {
          if (accumulatedReasoning) {
            const mergedToolCalls = toolCallsMap.size > 0
              ? Array.from(toolCallsMap.values())
              : undefined;
            provider.cacheFromStream(
              accumulatedContent || null,
              accumulatedReasoning,
              mergedToolCalls
            );
          }

          res.write('data: [DONE]\n\n');
          continue;
        }

        const dataLines = trimmedEvent.split('\n').filter(l => l.startsWith('data: '));
        for (const dataLine of dataLines) {
          const jsonStr = dataLine.slice(6);
          try {
            const chunk = JSON.parse(jsonStr) as ChatCompletionChunk;
            const transformedChunk = provider.transformStreamChunk(chunk, transformedBody);

            chunkCount++;
            if (chunkCount === 1) firstChunk = transformedChunk;
            lastChunk = transformedChunk;

            for (const choice of transformedChunk.choices) {
              if (choice.delta.reasoning_content) {
                accumulatedReasoning += choice.delta.reasoning_content;
              }
              if (choice.delta.content) {
                accumulatedContent += choice.delta.content;
              }
              if (choice.delta.tool_calls) {
                for (const tc of choice.delta.tool_calls) {
                  const idx = tc.index ?? 0;
                  const existing = toolCallsMap.get(idx);
                  if (existing) {
                    if (tc.function?.name) existing.function.name += tc.function.name;
                    if (tc.function?.arguments) existing.function.arguments += tc.function.arguments;
                  } else {
                    toolCallsMap.set(idx, {
                      id: tc.id ?? '',
                      type: 'function',
                      function: {
                        name: tc.function?.name ?? '',
                        arguments: tc.function?.arguments ?? '',
                      },
                    });
                  }
                }
              }
            }

            res.write(`data: ${JSON.stringify(transformedChunk)}\n\n`);
          } catch {
            res.write(`${dataLine}\n\n`);
          }
        }
      }
    }

    if (buffer.trim()) {
      const remaining = buffer.trim();
      if (remaining.startsWith('data: ')) {
        if (remaining === 'data: [DONE]') {
          if (accumulatedReasoning) {
            const mergedToolCalls = toolCallsMap.size > 0
              ? Array.from(toolCallsMap.values())
              : undefined;
            provider.cacheFromStream(
              accumulatedContent || null,
              accumulatedReasoning,
              mergedToolCalls
            );
          }
          res.write('data: [DONE]\n\n');
        } else {
          const jsonStr = remaining.slice(6);
          try {
            const chunk = JSON.parse(jsonStr) as ChatCompletionChunk;
            const transformedChunk = provider.transformStreamChunk(chunk, transformedBody);
            res.write(`data: ${JSON.stringify(transformedChunk)}\n\n`);
          } catch {
            res.write(`${remaining}\n\n`);
          }
        }
      }
    }
  } catch (err) {
    logger.error(`Stream error: ${err instanceof Error ? err.message : String(err)}`);
    
    logRequest({
      timestamp: new Date().toISOString(),
      requestId,
      provider: ctx.providerId,
      phase: 'error',
      data: { error: err instanceof Error ? err.message : String(err) },
      metadata: { chunkCount },
    });
  } finally {
    logRequest({
      timestamp: new Date().toISOString(),
      requestId,
      provider: ctx.providerId,
      phase: 'upstream_response',
      data: {
        chunkCount,
        firstChunk,
        lastChunk,
        accumulatedContent: accumulatedContent.substring(0, 200),
        accumulatedReasoning: accumulatedReasoning.substring(0, 200),
        toolCallsCount: toolCallsMap.size,
      },
      metadata: { stream: true },
    });

    res.end();
    logger.response(200, ctx.providerId, Date.now() - startTime);
  }
}

function buildForwardHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {};

  if (req.headers.authorization) {
    headers['Authorization'] = req.headers.authorization;
  }

  if (req.headers['content-type']) {
    headers['Content-Type'] = req.headers['content-type'];
  }

  if (req.headers.accept) {
    headers['Accept'] = req.headers.accept;
  }

  if (req.headers['user-agent']) {
    headers['User-Agent'] = `middle-proxy-ai/1.0 ${req.headers['user-agent']}`;
  }

  return headers;
}

function setResponseHeaders(res: Response, upstreamRes: globalThis.Response): void {
  const passthroughHeaders = [
    'x-request-id',
    'x-ratelimit-limit-requests',
    'x-ratelimit-limit-tokens',
    'x-ratelimit-remaining-requests',
    'x-ratelimit-remaining-tokens',
    'x-ratelimit-reset-requests',
    'x-ratelimit-reset-tokens',
  ];

  for (const header of passthroughHeaders) {
    const value = upstreamRes.headers.get(header);
    if (value) {
      res.setHeader(header, value);
    }
  }
}
