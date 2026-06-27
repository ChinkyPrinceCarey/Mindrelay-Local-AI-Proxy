import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { resolveProvider } from './middleware/router.js';
import { proxyHandler } from './middleware/proxy.js';
import { registry } from './providers/registry.js';
import { SERVER_PORT, SERVER_HOST } from './config/providers.js';
import { logger } from './utils/logger.js';
import { ProxyError } from './utils/errors.js';

const app = express();

app.use(express.json({ limit: '50mb' }));

app.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.all('/:provider/*rest', resolveProvider, proxyHandler as unknown as express.RequestHandler);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ProxyError) {
    logger.error(`${err.code}: ${err.message}`, err.details);
    res.status(err.statusCode).json({
      error: {
        message: err.message,
        type: err.code,
        ...err.details,
      },
    });
    return;
  }

  logger.error(`Unhandled error: ${err.message}`);
  res.status(500).json({
    error: {
      message: 'Internal proxy error',
      type: 'internal_error',
    },
  });
});

app.use((_req: Request, res: Response) => {
  res.status(404).json({
    error: {
      message: 'Not found. Use a provider route like /deepseek/v1 or /kimi/v1',
      type: 'not_found',
    },
  });
});

function printStartupBanner(): void {
  const configs = registry.getAllConfigs();
  const baseUrl = `http://${SERVER_HOST}:${SERVER_PORT}`;

  const lines = [
    '',
    '════════════════════════════════════════════════════════════',
    '',
    '  mindrelay — AI Proxy Running',
    '',
  ];

  for (const config of configs) {
    lines.push(`  ${config.name} Base URL:`);
    lines.push(`  ${baseUrl}${config.routePrefix}/v1`);
    lines.push('');
  }

  lines.push('────────────────────────────────────────────────────────────');
  lines.push('');
  lines.push('  Configure Android Studio:');
  lines.push('');

  for (const config of configs) {
    lines.push(`  ${config.name}:`);
    lines.push(`    Base URL:  ${baseUrl}${config.routePrefix}/v1`);
    lines.push(`    API Key:   <your ${config.name} API key>`);
    lines.push('');
  }

  lines.push('════════════════════════════════════════════════════════════');
  lines.push('');

  console.log(lines.join('\n'));
}

app.listen(SERVER_PORT, SERVER_HOST, () => {
  printStartupBanner();
  logger.info(`Proxy server listening on ${SERVER_HOST}:${SERVER_PORT}`);
});
