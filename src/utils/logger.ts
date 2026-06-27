const COLORS = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function timestamp(): string {
  return new Date().toISOString();
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>): void {
    const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
    console.log(`${COLORS.dim}[${timestamp()}]${COLORS.reset} ${COLORS.green}INFO${COLORS.reset} ${message}${metaStr}`);
  },

  warn(message: string, meta?: Record<string, unknown>): void {
    const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
    console.log(`${COLORS.dim}[${timestamp()}]${COLORS.reset} ${COLORS.yellow}WARN${COLORS.reset} ${message}${metaStr}`);
  },

  error(message: string, meta?: Record<string, unknown>): void {
    const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
    console.error(`${COLORS.dim}[${timestamp()}]${COLORS.reset} ${COLORS.red}ERROR${COLORS.reset} ${message}${metaStr}`);
  },

  request(method: string, path: string, providerId: string): void {
    console.log(
      `${COLORS.dim}[${timestamp()}]${COLORS.reset} ${COLORS.cyan}REQ${COLORS.reset}  ${COLORS.blue}${method}${COLORS.reset} ${path} → ${providerId}`
    );
  },

  response(statusCode: number, providerId: string, durationMs: number): void {
    const color = statusCode >= 400 ? COLORS.red : COLORS.green;
    console.log(
      `${COLORS.dim}[${timestamp()}]${COLORS.reset} ${color}RES${COLORS.reset}  ${statusCode} from ${providerId} (${durationMs}ms)`
    );
  },

  translation(action: string, providerId: string): void {
    console.log(
      `${COLORS.dim}[${timestamp()}]${COLORS.reset} ${COLORS.yellow}XFORM${COLORS.reset} ${action} [${providerId}]`
    );
  },
};
