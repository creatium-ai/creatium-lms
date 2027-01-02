import type { LtiOtherLms, LtiSharedCourse } from '@open-lms/contracts';

export const SHARED_ID = '7c1d2a52-8f0e-4d5e-9a57-2f1f8f0c0a77';
export const COURSE_ID = '8d2e3b63-9f1f-4e6f-8b68-3a2a9a1d1b88';
export const OTHER_LMS: LtiOtherLms = {
  issuer: 'https://campus.example.org',
  clientId: 'open-lms',
  deploymentId: '1',
  authenticationUrl: 'https://campus.example.org/auth',
  tokenUrl: 'https://campus.example.org/token',
  jwksUrl: 'https://campus.example.org/keys',
};

/** "Safety basics" for "Partner campus", not set up yet, changed by what a test passes. */
export const aShared = (changes: Partial<LtiSharedCourse> = {}): LtiSharedCourse => ({
  id: SHARED_ID,
  name: 'Partner campus',
  course: { id: COURSE_ID, title: 'Safety basics' },
  otherLms: null,
  sendScores: false,
  ours: {
    loginUrl: `https://lms.example.org/auth/lti/${SHARED_ID}/login`,
    launchUrl: `https://lms.example.org/auth/lti/${SHARED_ID}/launch`,
    jwksUrl: `https://lms.example.org/lti/jwks/${SHARED_ID}`,
  },
  updatedAt: '2026-12-01T09:00:00.000Z',
  ...changes,
});
