type Settings = Record<string, string | undefined>;

function positiveWholeNumber(env: Settings, name: string): number | undefined {
  const raw = env[name];
  if (raw === undefined || raw === '') {
    return undefined;
  }
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be a whole number above 0 or left empty`);
  }
  return value;
}

/** One pair of optional limits for the install, applied independently to each organisation. */
export function companyLimits(env: Settings = process.env) {
  return {
    maxPeople: positiveWholeNumber(env, 'COMPANY_MAX_PEOPLE'),
    maxStorageMb: positiveWholeNumber(env, 'COMPANY_MAX_STORAGE_MB'),
  };
}

/** Throw inside the write transaction so a refused batch leaves nothing behind. */
export class CompanyLimitError extends Error {
  constructor(
    readonly kind: 'people' | 'storage' | 'categories',
    readonly limit: number,
    readonly refused?: number,
  ) {
    super(`Company ${kind} limit reached (${limit}${kind === 'storage' ? ' MB' : ''})`);
  }
}
