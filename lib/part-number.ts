export function normalizePartNumber(raw: string | null | undefined): string {
  return (raw ?? '').toUpperCase().replace(/[ ./-]/g, '');
}

export function isExactPartMatch(
  requestedPartNumber: string | null | undefined,
  confirmedPartNumber: string | null | undefined,
): boolean | undefined {
  const reqNorm = normalizePartNumber(requestedPartNumber);
  const confNorm = normalizePartNumber(confirmedPartNumber);
  if (!reqNorm || !confNorm) return undefined;
  return reqNorm === confNorm;
}
