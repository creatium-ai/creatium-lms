import { describe, expect, it } from 'vitest';
import {
  CheckJoinBody,
  CheckJoinResponse,
  CompanyRegistrationBody,
  JoinCompanyBody,
  REGISTRATION_LIMITS,
  WorkDomain,
} from '../company-registration.js';
import { isPublicMail } from '../public-mail.js';

const body = { enabled: true, needsApproval: true, domains: ['school.example'], revision: 0 };
const accepts = (changes: object) => CompanyRegistrationBody.safeParse({ ...body, ...changes });

describe('a domain of a company', () => {
  it('is kept in lower case, without spaces around it', () => {
    expect(WorkDomain.parse(' Team.School.Example ')).toBe('team.school.example');
  });

  it.each(['school', '@school.example', 'a b.example', '*.example', '10.0.0.1', 'a..example', ''])(
    'is not %j',
    (typed) => {
      expect(WorkDomain.safeParse(typed).success).toBe(false);
    },
  );

  it.each([
    'gmail.com',
    'GMAIL.com',
    'outlook.com',
    'yahoo.co.uk',
    'icloud.com',
    'comcast.net',
    'orange.fr',
  ])('is never the public mail service %s', (domain) => {
    expect(isPublicMail(domain.toLowerCase())).toBe(true);
    expect(WorkDomain.safeParse(domain).success).toBe(false);
  });

  it('may only look like one of those services', () => {
    expect(isPublicMail('gmail.com.school.example')).toBe(false);
    expect(WorkDomain.safeParse('notgmail.com').success).toBe(true);
  });
});

describe('the setting', () => {
  it('cannot be on without a domain, and can be off without one', () => {
    expect(accepts({ domains: [] }).success).toBe(false);
    expect(accepts({ domains: [], enabled: false }).success).toBe(true);
  });

  it('takes so many domains and no more', () => {
    const domains = Array.from(
      { length: REGISTRATION_LIMITS.domains },
      (_, at) => `d${at}.example`,
    );
    expect(accepts({ domains }).success).toBe(true);
    expect(accepts({ domains: [...domains, 'one-more.example'] }).success).toBe(false);
  });
});

it('takes a code of six digits or the longer one, in any case', () => {
  const id = '9d2e15bd-bb7b-45af-a10a-e53458983a3d';
  const taken = (code: string) => CheckJoinBody.safeParse({ id, code });
  expect(taken('015237').success).toBe(true);
  expect(taken(' km7pq2rst4 ').data?.code).toBe('KM7PQ2RST4');
  for (const code of ['01523', '0152370', 'KM7PQ2RST', 'KM7PQ2RSTO', '7KMPQ2RST4']) {
    expect(taken(code).success, code).toBe(false);
  }
});

it('asks for a company and an address, and takes nothing else', () => {
  const asked = { company: 'north-1', email: 'lea@school.example' };
  expect(JoinCompanyBody.safeParse(asked).success).toBe(true);
  expect(JoinCompanyBody.safeParse({ ...asked, role: 'admin' }).success).toBe(false);
  expect(JoinCompanyBody.safeParse({ ...asked, email: 'lea' }).success).toBe(false);
});

it('answers a right code with a link of their own, or that an admin decides', () => {
  expect(CheckJoinResponse.parse({ token: 'abc' })).toEqual({ token: 'abc' });
  expect(CheckJoinResponse.parse({ waiting: true })).toEqual({ waiting: true });
  expect(CheckJoinResponse.safeParse({ waiting: false }).success).toBe(false);
});
