export class ProxyError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code: string,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ProxyError';
  }
}

export class UnknownProviderError extends ProxyError {
  constructor(route: string) {
    super(`Unknown provider for route: ${route}`, 404, 'unknown_provider', { route });
    this.name = 'UnknownProviderError';
  }
}

export class UpstreamError extends ProxyError {
  constructor(
    message: string,
    public upstreamStatusCode: number,
    providerId: string
  ) {
    super(message, 502, 'upstream_error', { upstreamStatusCode, providerId });
    this.name = 'UpstreamError';
  }
}

export class MalformedRequestError extends ProxyError {
  constructor(message: string) {
    super(message, 400, 'malformed_request');
    this.name = 'MalformedRequestError';
  }
}
