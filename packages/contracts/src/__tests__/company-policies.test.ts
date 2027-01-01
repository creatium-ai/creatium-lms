import { describe, expect, it } from 'vitest';
import {
  AcceptPolicyBody,
  COMPANY_POLICY_LIMITS,
  CompanyPolicyChangesBody,
  NewCompanyPolicyBody,
  PolicyPeopleQuery,
} from '../company-policies.js';
import { pageOfText } from '../policy-page.js';

const ATTEMPT = '5f0c8a52-7c1e-4e0b-9f1d-3a2b4c5d6e7f';
const GIVEN = {
  title: 'Code of conduct',
  content: { kind: 'text', text: 'Be kind.' },
  mustAccept: true,
  publish: false,
};
const made = (more: object) => NewCompanyPolicyBody.safeParse({ ...GIVEN, key: ATTEMPT, ...more });
const text = (words: string) => ({ content: { kind: 'text', text: words } });
const link = (url: string) => ({ content: { kind: 'link', url } });

describe('a policy', () => {
  it('may be a page, as it may be plain text', () => {
    const content = { kind: 'page', doc: pageOfText('Be kind.\n\nAlways.') };
    expect(made({ content }).data?.content).toEqual(content);
  });

  it('keeps its lines as they were typed, whatever ends them', () => {
    expect(made(text('  One\r\n\r\n\tTwo\rThree  ')).data?.content).toEqual({
      kind: 'text',
      text: 'One\n\n\tTwo\nThree',
    });
  });

  it('keeps marks that would be code on a page as the letters they are', () => {
    const words = '<script>alert(1)</script> & **bold**';
    expect(made(text(words)).data?.content).toEqual({ kind: 'text', text: words });
  });

  it.each([
    ['no title', { title: '  ' }],
    ['a title on two lines', { title: 'One\nTwo' }],
    ['a title that is too long', { title: 'x'.repeat(COMPANY_POLICY_LIMITS.title + 1) }],
    ['no words', text(' \n ')],
    ['words with a control character', text('a\u0000b')],
    ['too many words', text('x'.repeat(COMPANY_POLICY_LIMITS.text + 1))],
    ['a link without https', link('http://example.test')],
    ['a link that runs code', link('javascript:alert(1)')],
    ['a link with a name and password in it', link('https://a:b@example.test')],
    ['words and a link', { content: { kind: 'text', text: 'One', url: 'https://example.test' } }],
    ['something it does not know', { audience: 'all' }],
  ])('is refused with %s', (_what, more) => {
    expect(made(more).success).toBe(false);
  });

  it('may be a page with https', () => {
    expect(made(link('https://example.test/rules')).success).toBe(true);
  });
});

it('is changed only from a version the sender saw', () => {
  expect(CompanyPolicyChangesBody.safeParse(GIVEN).success).toBe(false);
  expect(CompanyPolicyChangesBody.safeParse({ ...GIVEN, revision: 0 }).success).toBe(true);
});

it('is accepted in a version, never without one or as a draft', () => {
  expect(AcceptPolicyBody.safeParse({}).success).toBe(false);
  expect(AcceptPolicyBody.safeParse({ version: 0 }).success).toBe(false);
  expect(AcceptPolicyBody.safeParse({ version: 2 }).success).toBe(true);
});

it('shows everybody unless it is told whom', () => {
  expect(PolicyPeopleQuery.parse({})).toEqual({ limit: COMPANY_POLICY_LIMITS.pageSize });
  expect(PolicyPeopleQuery.safeParse({ accepted: 'maybe' }).success).toBe(false);
});
