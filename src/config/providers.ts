import type { ProviderConfig } from '../types.js';

export const DEEPSEEK_CONFIG: ProviderConfig = {
  id: 'deepseek',
  name: 'DeepSeek',
  routePrefix: '/deepseek',
  baseUrl: 'https://api.deepseek.com',
};

export const KIMI_CONFIG: ProviderConfig = {
  id: 'kimi',
  name: 'Moonshot Kimi',
  routePrefix: '/kimi',
  baseUrl: 'https://api.moonshot.ai',
};

export const PROVIDERS: ProviderConfig[] = [
  DEEPSEEK_CONFIG,
  KIMI_CONFIG,
];

export const SERVER_PORT = parseInt(process.env.PORT ?? '8787', 10);
export const SERVER_HOST = process.env.HOST ?? 'localhost';
