import { companyCount, type Database } from '@open-lms/db';
import { reasonOf } from '../errors.js';
import { type Log, type LogEntry } from '../http/request-context.js';

const SETTING = 'COMPANY_SIGN_UP_MAX_COMPANIES';
const NEAR_SHARES = [80, 90] as const;
const FULL = 100;

const nearMarks = (limit: number): number[] =>
  NEAR_SHARES.map((share) => Math.ceil((limit * share) / FULL));

const line = (companies: number, limit: number): LogEntry => ({
  level: 'warn',
  msg:
    companies < limit
      ? 'companies near the limit'
      : 'company limit reached, no new company can be made',
  companies,
  limit,
  setting: SETTING,
});

/** Once a new company is there to stay. Only the one that reaches a mark says so. */
export function logCompanyMark(log: Log, companies: number | undefined, limit?: number): void {
  if (companies === undefined || limit === undefined) {
    return;
  }
  if (companies === limit || nearMarks(limit).includes(companies)) {
    log(line(companies, limit));
  }
}

/** At start, which is also when a new or lowered limit counts for the first time. */
export async function warnNearCompanyLimit(
  db: () => Database,
  log: Log,
  limit?: number,
): Promise<void> {
  if (limit === undefined) {
    return;
  }
  try {
    const companies = await companyCount(db());
    if (companies >= Math.min(...nearMarks(limit))) {
      log(line(companies, limit));
    }
  } catch (err) {
    log({ level: 'warn', msg: 'could not count the companies', error: reasonOf(err) });
  }
}
