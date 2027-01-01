export type Log = (level: 'info' | 'warn' | 'error', message: string, fields?: Record<string, unknown>) => void;

/** One JSON object per line. Never a token, a password, a message body or the coordinates of a player. */
export const makeLog = (process: string): Log => (level, message, fields) => {
  console[level === 'info' ? 'log' : level](JSON.stringify({ at: new Date().toISOString(), level, process, message, ...fields }));
};
