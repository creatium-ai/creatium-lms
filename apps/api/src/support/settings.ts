import { type PaidSupport } from '@open-lms/contracts';
import { z } from 'zod';

type Env = Readonly<Record<string, string | undefined>>;

export interface SupportSettings {
  /** Where requests are emailed. */
  email: string;
  /** What is offered for money. */
  paid?: PaidSupport;
}

const Address = z.email().max(320);
const MOST_LINES = 6;
const LONGEST = { price: 40, line: 80 } as const;

const linesOf = (value = ''): string[] =>
  value
    .split('|')
    .map((line) => line.trim())
    .filter((line) => line !== '');

/** SUPPORT_PRICE and SUPPORT_INCLUDES go together. Half of it is refused, so a typo is seen. */
function paidSupport(env: Env): PaidSupport | undefined {
  const price = env.SUPPORT_PRICE?.trim() ?? '';
  const includes = linesOf(env.SUPPORT_INCLUDES);
  if (price === '' && includes.length === 0) {
    return undefined;
  }
  if (price === '' || includes.length === 0) {
    throw new Error('SUPPORT_PRICE and SUPPORT_INCLUDES go together: set both, or neither');
  }
  if (price.length > LONGEST.price) {
    throw new Error(`SUPPORT_PRICE must be up to ${LONGEST.price} characters`);
  }
  if (includes.length > MOST_LINES || includes.some((line) => line.length > LONGEST.line)) {
    throw new Error(
      `SUPPORT_INCLUDES must be up to ${MOST_LINES} lines of up to ${LONGEST.line} characters, with | between them`,
    );
  }
  return { price, includes };
}

/** SUPPORT_EMAIL is where admins' questions go. Without it the LMS has no "Get help". */
export function supportSettings(env: Env): SupportSettings | undefined {
  const email = env.SUPPORT_EMAIL?.trim();
  const paid = paidSupport(env);
  if (!email) {
    if (paid) {
      throw new Error('SUPPORT_PRICE needs SUPPORT_EMAIL, the address people write to');
    }
    return undefined;
  }
  if (!Address.safeParse(email).success) {
    throw new Error('SUPPORT_EMAIL must be one email address, such as help@example.com, or empty');
  }
  return { email, ...(paid && { paid }) };
}
