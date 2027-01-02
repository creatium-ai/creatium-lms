import { expect, it } from 'vitest';
import {
  CheckCompanySignUpResponse,
  CompanySignInPass,
  CompanySignUpBody,
  ConfirmCompanySignUpBody,
  ConfirmCompanySignUpResponse,
  GoogleCompanyBody,
  NewLmsBody,
  NOT_SEEN,
} from '../index.js';

const company = { name: 'Birch Grove', email: 'team@example.test', slug: 'birch-grove' };
const confirmation = {
  id: '50d43792-57ac-4f15-bd91-bce9369c7757',
  code: '012345',
  password: '  test phrase  ',
};

it('normalizes the company and email, and accepts only the three fields needed to send mail', () => {
  expect(
    CompanySignUpBody.parse({ ...company, name: ' Birch Grove ', email: ' Team@EXAMPLE.TEST ' }),
  ).toEqual(company);
  for (const change of [
    { slug: 'start' },
    { name: 'Birch\r\nGrove' },
    { name: 'Birch\u2028Grove' },
    { email: 'not an email' },
    { password: confirmation.password },
  ]) {
    expect(CompanySignUpBody.safeParse({ ...company, ...change }).success).toBe(false);
  }
});

it.each([
  ['email sign-up', CompanySignUpBody.shape.name],
  ['Google sign-up', GoogleCompanyBody.shape.name],
  ['another LMS', NewLmsBody.shape.name],
] as const)('requires a visible company name for %s without removing joiners', (_, field) => {
  for (const name of ['\u200c', '\u200d', '\u2800', ' \u2800\u200d ']) {
    expect(field.safeParse(name).error?.issues).toMatchObject([{ message: NOT_SEEN }]);
  }
  for (const name of ['آموزش\u200cگاه', '👩\u200d🏫']) {
    expect(field.parse(name)).toBe(name);
  }
});

it('keeps leading zeroes and spaces and binds the code to the original details', () => {
  expect(ConfirmCompanySignUpBody.parse(confirmation)).toEqual(confirmation);
  for (const change of [
    { code: '12345' },
    { code: 'a12345' },
    { code: 123456 },
    { password: 'short' },
    { email: 'other@example.test' },
    { slug: 'other' },
  ]) {
    expect(ConfirmCompanySignUpBody.safeParse({ ...confirmation, ...change }).success).toBe(false);
  }
});

it('takes the proof in place of the code, never both, and lets the password be left out', () => {
  const { id, code } = confirmation;
  const proof = 'p'.repeat(43);
  expect(CheckCompanySignUpResponse.parse({ proof })).toEqual({ proof });
  const accepts = (body: object) => ConfirmCompanySignUpBody.safeParse(body).success;
  expect(accepts({ id, proof })).toBe(true);
  expect(accepts({ id, code })).toBe(true);
  expect(accepts({ id })).toBe(false);
  expect(accepts({ id, code, proof })).toBe(false);
  expect(accepts({ id, proof, password: '' })).toBe(false);
  expect(accepts({ id, proof: code })).toBe(false);
});

it('keeps the optional sign-in pass in the confirmation response', () => {
  const success = { ok: true };
  const withPass = { ...success, signInPass: 'example.sign.in.pass' };
  expect(ConfirmCompanySignUpResponse.parse(success)).toEqual(success);
  expect(ConfirmCompanySignUpResponse.parse(withPass)).toEqual(withPass);
});

it('tells someone with an account from someone new, and never gives a proof with it', () => {
  const existing = { existing: true, signInPass: 'example.sign.in.pass' };
  expect(CheckCompanySignUpResponse.parse(existing)).toEqual(existing);
  expect(CheckCompanySignUpResponse.parse({ existing: true })).toEqual({ existing: true });
  for (const other of [{}, { existing: false }, { proof: 'short' }]) {
    expect(CheckCompanySignUpResponse.safeParse(other).success).toBe(false);
  }
});

it('allows only a bounded URL-safe pass to go on to sign-in', () => {
  const tail = '.1900000000.' + 'n'.repeat(22) + '.' + 'm'.repeat(43);
  const pass = 'a'.repeat(176) + tail;
  expect(CompanySignInPass.parse(pass)).toBe(pass);
  for (const malformed of ['', 'x' + pass, 'a=' + tail, pass.slice(1, -1), pass + '\n']) {
    expect(CompanySignInPass.safeParse(malformed).success).toBe(false);
  }
});
