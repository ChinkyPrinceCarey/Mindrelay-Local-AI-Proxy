import { BaseProvider } from './base.js';
import { DEEPSEEK_CONFIG } from '../config/providers.js';
import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatCompletionChunk,
} from '../types.js';

export class DeepSeekProvider extends BaseProvider {
  constructor() {
    super(DEEPSEEK_CONFIG);
  }

  transformRequest(body: ChatCompletionRequest): ChatCompletionRequest {
    const transformed = { ...body };

    this.injectReasoningIntoHistory(transformed.messages, true);

    if (!transformed.thinking) {
      transformed.thinking = { type: 'enabled' };
    }

    if (!transformed.reasoning_effort) {
      transformed.reasoning_effort = 'high';
    }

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
