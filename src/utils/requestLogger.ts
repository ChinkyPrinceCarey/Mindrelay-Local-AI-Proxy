import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const LOG_DIR = process.env.LOG_DIR || '/tmp/mindrelay-logs';
const REQUEST_LOG = process.env.REQUEST_LOG === 'true';

if (REQUEST_LOG && !existsSync(LOG_DIR)) {
  mkdirSync(LOG_DIR, { recursive: true });
}

export interface RequestLogEntry {
  timestamp: string;
  requestId: string;
  provider: string;
  phase: 'incoming' | 'transformed' | 'upstream_response' | 'error';
  data: unknown;
  metadata?: Record<string, unknown>;
}

export function logRequest(entry: RequestLogEntry): void {
  if (!REQUEST_LOG) return;

  const filename = join(LOG_DIR, `${entry.timestamp.replace(/[:.]/g, '-')}-${entry.requestId}-${entry.phase}.json`);
  
  try {
    writeFileSync(filename, JSON.stringify(entry, null, 2));
    console.log(`[REQUEST_LOG] ${entry.phase} → ${filename}`);
  } catch (err) {
    console.error(`[REQUEST_LOG] Failed to write ${filename}:`, err);
  }
}

export function createRequestId(): string {
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
