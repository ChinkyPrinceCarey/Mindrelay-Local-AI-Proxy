import type { Request, Response, NextFunction } from 'express';
import { registry } from '../providers/registry.js';
import type { RequestContext } from '../types.js';

export function resolveProvider(req: Request, _res: Response, next: NextFunction): void {
  try {
    const { provider, config } = registry.resolve(req.path);
    const upstreamUrl = provider.resolveUpstreamUrl(req.path);

    (req as Request & { providerContext: RequestContext }).providerContext = {
      providerId: config.id,
      providerConfig: config,
      upstreamUrl,
      requestId: crypto.randomUUID(),
    };

    next();
  } catch (err) {
    next(err);
  }
}
