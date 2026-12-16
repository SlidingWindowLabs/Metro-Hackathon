const QUOTE = String.fromCharCode(34);

export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@]/.test(s)) {
    s = `'${s}`;
  }
  return QUOTE + s.split(QUOTE).join(QUOTE + QUOTE) + QUOTE;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ];
  return `${lines.join('\r\n')}\r\n`;
}
