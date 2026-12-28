export type LevelEnv = Partial<Record<'LOG_LEVEL' | 'NODE_ENV', string>>;

const LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent'];

/** A wrong LOG_LEVEL stops the start. The logger's own message would not name the setting. */
export function resolveLevel(env: LevelEnv): string {
  if (env.LOG_LEVEL) {
    const level = env.LOG_LEVEL.toLowerCase();
    if (!LEVELS.includes(level)) {
      throw new Error(`LOG_LEVEL must be one of ${LEVELS.join(', ')}`);
    }
    return level;
  }
  return env.NODE_ENV === 'development' ? 'debug' : 'info';
}
