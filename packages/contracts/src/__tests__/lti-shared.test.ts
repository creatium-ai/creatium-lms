import { expect, it } from 'vitest';
import { AddLtiSharedCourse, ChangeLtiSharedCourse, FinishLtiVisit } from '../lti-shared.js';

const ID = '0b8f6a0e-6a55-4d0e-9d55-0d0f5f8f6a01';
const OTHER = {
  issuer: 'https://campus.example.org',
  clientId: 'open-lms',
  deploymentId: '1',
  authenticationUrl: 'https://campus.example.org/auth',
  tokenUrl: 'https://campus.example.org/token',
  jwksUrl: 'https://campus.example.org/keys',
};
const isRight = (otherLms: object) => ChangeLtiSharedCourse.safeParse({ otherLms }).success;

it('takes the whole of the other LMS or nothing of it', () => {
  expect(isRight(OTHER)).toBe(true);
  for (const field of Object.keys(OTHER)) {
    expect(isRight({ ...OTHER, [field]: undefined })).toBe(false);
  }
});

it('takes no address that is not one of the web', () => {
  expect(isRight({ ...OTHER, tokenUrl: 'javascript:alert(1)' })).toBe(false);
  expect(isRight({ ...OTHER, jwksUrl: 'campus' })).toBe(false);
});

it('never moves a shared course to another course', () => {
  expect(ChangeLtiSharedCourse.safeParse({ name: 'Campus', courseId: ID }).success).toBe(false);
  expect(ChangeLtiSharedCourse.safeParse({}).success).toBe(false);
});

it('needs a name that can be seen', () => {
  const named = (name: string) => AddLtiSharedCourse.safeParse({ name, courseId: ID }).success;
  expect(named('Campus')).toBe(true);
  expect(named('\u200b')).toBe(false);
});

it('ends a visit only with the secret of the browser that began it', () => {
  const secret = 'a'.repeat(43);
  const ends = (browserKey: string) =>
    FinishLtiVisit.safeParse({ idToken: 'signed', state: secret, browserKey }).success;
  expect(ends(secret)).toBe(true);
  expect(ends('')).toBe(false);
});
