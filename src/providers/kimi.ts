import { BaseProvider } from './base.js';
import { KIMI_CONFIG } from '../config/providers.js';
import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatCompletionChunk,
} from '../types.js';
import { logger } from '../utils/logger.js';

const ALWAYS_THINKING_MODELS = ['kimi-k2.7-code', 'kimi-k2.7-code-highspeed'];
const PRESERVED_THINKING_MODELS = ['kimi-k2.7-code', 'kimi-k2.7-code-highspeed', 'kimi-k2.6'];

export class KimiProvider extends BaseProvider {
  constructor() {
    super(KIMI_CONFIG);
  }

  transformRequest(body: ChatCompletionRequest): ChatCompletionRequest {
    const transformed = { ...body };
    const modelId = transformed.model || '';

    const isAlwaysThinking = ALWAYS_THINKING_MODELS.includes(modelId);
    const supportsPreserved = PRESERVED_THINKING_MODELS.includes(modelId);
    
    const mustPreserve = isAlwaysThinking || supportsPreserved;

    this.normalizeMessagesForKimi(transformed);

    if (mustPreserve) {
      this.injectReasoningIntoHistory(transformed.messages, mustPreserve);
    } else {
      this.stripReasoningFromHistory(transformed.messages);
    }

    if (isAlwaysThinking) {
      transformed.thinking = { type: 'enabled', keep: 'all' };
    } else if (supportsPreserved) {
      if (!transformed.thinking) {
        transformed.thinking = { type: 'enabled', keep: 'all' };
      } else if (transformed.thinking.type !== 'disabled') {
        transformed.thinking.keep = 'all';
      }
    } else {
      if (!transformed.thinking) {
        transformed.thinking = { type: 'enabled' };
      }
    }

    delete transformed.reasoning_effort;

    return transformed;
  }

  private normalizeMessagesForKimi(body: ChatCompletionRequest): void {
    let normalized = 0;

    for (let i = 0; i < body.messages.length; i++) {
      const msg = body.messages[i];

      if (msg.role === 'developer' as string) {
        body.messages[i] = { ...msg, role: 'system' };
        normalized++;
        continue;
      }

      if (Array.isArray(msg.content) && msg.content.length === 1 && msg.content[0].type === 'text') {
        body.messages[i] = { ...msg, content: msg.content[0].text || '' };
        normalized++;
      }
    }

    if (normalized > 0) {
      logger.translation(
        `normalized ${normalized} message(s) for Kimi compatibility`,
        this.getId()
      );
    }
  }

  transformResponse(
    body: ChatCompletionResponse,
    originalRequest: ChatCompletionRequest
  ): ChatCompletionResponse {
    this.cacheFromNonStreamingResponse(body, originalRequest);
    return body;
  }

  transformStreamChunk(
    chunk: ChatCompletionChunk,
    _originalRequest: ChatCompletionRequest
  ): ChatCompletionChunk {
    return chunk;
  }

  getThinkingHeaders(): Record<string, string> {
    return {};
  }
}
