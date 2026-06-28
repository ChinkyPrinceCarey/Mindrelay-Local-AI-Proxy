import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatCompletionChunk,
  ProviderConfig,
  ChatMessage,
} from '../types.js';
import { logger } from '../utils/logger.js';
import { createHash } from 'node:crypto';

const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_SIZE = 50000;

interface CacheEntry {
  reasoningContent: string;
  timestamp: number;
}

export abstract class BaseProvider {
  constructor(protected config: ProviderConfig) {}

  getId(): string {
    return this.config.id;
  }

  getConfig(): ProviderConfig {
    return this.config;
  }

  resolveUpstreamUrl(path: string): string {
    const stripped = path.replace(this.config.routePrefix, '');
    return `${this.config.baseUrl}${stripped}`;
  }

  private reasoningCache = new Map<string, CacheEntry>();

  private computeAssistantKey(message: ChatMessage): string {
    const content = typeof message.content === 'string'
      ? message.content
      : JSON.stringify(message.content ?? '');

    let toolCallsSig = '';
    if (message.tool_calls && message.tool_calls.length > 0) {
      toolCallsSig = message.tool_calls
        .map(tc => `${tc.function.name}:${tc.function.arguments}`)
        .join('|');
    }

    const raw = `${content}|||${toolCallsSig}`;
    return createHash('sha256').update(raw).digest('hex');
  }

  cacheReasoning(assistantMessage: ChatMessage, reasoningContent: string): void {
    if (!reasoningContent) return;

    const key = this.computeAssistantKey(assistantMessage);
    this.reasoningCache.set(key, {
      reasoningContent,
      timestamp: Date.now(),
    });

    if (this.reasoningCache.size > MAX_CACHE_SIZE) {
      let oldestKey: string | undefined;
      let oldestTime = Infinity;
      for (const [k, v] of this.reasoningCache) {
        if (v.timestamp < oldestTime) {
          oldestTime = v.timestamp;
          oldestKey = k;
        }
      }
      if (oldestKey) this.reasoningCache.delete(oldestKey);
    }
  }

  lookupReasoning(assistantMessage: ChatMessage): string | undefined {
    const key = this.computeAssistantKey(assistantMessage);
    const entry = this.reasoningCache.get(key);
    if (!entry) return undefined;

    if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
      this.reasoningCache.delete(key);
      return undefined;
    }

    return entry.reasoningContent;
  }

  injectReasoningIntoHistory(messages: ChatMessage[], mustPreserve: boolean): number {
    let injected = 0;

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (msg.role !== 'assistant') continue;

      if (msg.reasoning_content !== undefined && msg.reasoning_content !== null) {
        continue;
      }

      const cached = this.lookupReasoning(msg);
      if (cached !== undefined) {
        messages[i] = { ...msg, reasoning_content: cached };
        injected++;
      } else if (mustPreserve) {
        messages[i] = { ...msg, reasoning_content: '' };
        injected++;
      }
    }

    if (injected > 0) {
      logger.translation(
        `injected reasoning_content into ${injected} assistant message(s)`,
        this.getId()
      );
    }

    return injected;
  }

  stripReasoningFromHistory(messages: ChatMessage[]): number {
    let stripped = 0;

    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (msg.role !== 'assistant') continue;

      if (msg.reasoning_content !== undefined) {
        const { reasoning_content, ...rest } = msg;
        messages[i] = rest as ChatMessage;
        stripped++;
      }
    }

    if (stripped > 0) {
      logger.translation(
        `stripped reasoning_content from ${stripped} assistant message(s)`,
        this.getId()
      );
    }

    return stripped;
  }

  cacheFromNonStreamingResponse(
    response: ChatCompletionResponse,
    _originalRequest: ChatCompletionRequest
  ): void {
    for (const choice of response.choices) {
      if (choice.message.reasoning_content) {
        this.cacheReasoning(
          {
            role: 'assistant',
            content: choice.message.content,
            tool_calls: choice.message.tool_calls,
          },
          choice.message.reasoning_content
        );
        logger.translation('cached reasoning_content from response', this.getId());
      }
    }
  }

  cacheFromStream(
    content: string | null,
    reasoningContent: string,
    toolCalls: ChatMessage['tool_calls']
  ): void {
    if (!reasoningContent) return;
    this.cacheReasoning(
      { role: 'assistant', content, tool_calls: toolCalls },
      reasoningContent
    );
    logger.translation('cached reasoning_content from stream', this.getId());
  }

  abstract transformRequest(body: ChatCompletionRequest): ChatCompletionRequest;

  abstract transformResponse(
    body: ChatCompletionResponse,
    originalRequest: ChatCompletionRequest
  ): ChatCompletionResponse;

  abstract transformStreamChunk(
    chunk: ChatCompletionChunk,
    originalRequest: ChatCompletionRequest
  ): ChatCompletionChunk;

  abstract getThinkingHeaders(): Record<string, string>;
}
