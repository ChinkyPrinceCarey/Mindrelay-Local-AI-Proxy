import { BaseProvider } from './base.js';
import { KIMI_CONFIG } from '../config/providers.js';
import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatCompletionChunk,
} from '../types.js';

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
