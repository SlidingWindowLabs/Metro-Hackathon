import 'server-only';

export type LogEntry = {
  level: 'info' | 'warn' | 'error';
  action?: string;
  route?: string;
  reqId: string;
  actor?: 'buyer' | 'supplier' | 'operator' | 'system';
  ok?: boolean;
  code?: string;
  pg?: string | null;
  ms?: number;
};

export function log(entry: LogEntry) {
  const record: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level: entry.level,
    reqId: entry.reqId,
  };
  if (entry.action !== undefined) record.action = entry.action;
  if (entry.route !== undefined) record.route = entry.route;
  if (entry.actor !== undefined) record.actor = entry.actor;
  if (entry.ok !== undefined) record.ok = entry.ok;
  if (entry.code !== undefined) record.code = entry.code;
  if (entry.pg !== undefined) record.pg = entry.pg;
  if (entry.ms !== undefined) record.ms = entry.ms;

  console.log(JSON.stringify(record));
}
