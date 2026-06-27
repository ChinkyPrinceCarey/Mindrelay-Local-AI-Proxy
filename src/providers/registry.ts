import { BaseProvider } from './base.js';
import { DeepSeekProvider } from './deepseek.js';
import { KimiProvider } from './kimi.js';
import { PROVIDERS } from '../config/providers.js';
import type { ProviderConfig } from '../types.js';
import { UnknownProviderError } from '../utils/errors.js';

class ProviderRegistry {
  private providers = new Map<string, BaseProvider>();

  constructor() {
    this.register(new DeepSeekProvider());
    this.register(new KimiProvider());
  }

  register(provider: BaseProvider): void {
    this.providers.set(provider.getId(), provider);
  }

  resolve(path: string): { provider: BaseProvider; config: ProviderConfig } {
    for (const [, provider] of this.providers) {
      const config = provider.getConfig();
      if (path.startsWith(config.routePrefix)) {
        return { provider, config };
      }
    }
    throw new UnknownProviderError(path);
  }

  getAllConfigs(): ProviderConfig[] {
    return PROVIDERS;
  }

  getProvider(id: string): BaseProvider | undefined {
    return this.providers.get(id);
  }
}

export const registry = new ProviderRegistry();
