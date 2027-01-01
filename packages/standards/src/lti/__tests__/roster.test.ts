import { describe, expect, it } from 'vitest';
import { resourceLinkClaims } from '../id-token.js';
import { asksForLearners, membershipContainer, RosterQuery } from '../roster.js';
import { readTokenRequest } from '../token-request.js';
import { CLAIMS, CLIENT_ASSERTION_TYPE, LEARNER_ROLE, ROSTER_SCOPE } from '../vocabulary.js';

const URL = 'https://lms.example.test/lti/contexts/course-1/memberships';
const context = { id: 'course-1', title: 'Pricing calls' };

describe('a page of who is in a course', () => {
  it('names each person by the id of their launches, as an active learner', () => {
    const person = { name: 'Ada Lane', givenName: 'Ada', familyName: 'Lane' };
    expect(membershipContainer(URL, context, [{ subject: 's-1', person }])).toEqual({
      id: URL,
      context,
      members: [
        {
          status: 'Active',
          user_id: 's-1',
          roles: [LEARNER_ROLE],
          name: 'Ada Lane',
          given_name: 'Ada',
          family_name: 'Lane',
        },
      ],
    });
  });

  it.each([
    [undefined, true],
    ['Learner', true],
    [LEARNER_ROLE, true],
    ['Instructor', false],
  ])('has learners only: role %s', (role, expected) => {
    expect(asksForLearners(role)).toBe(expected);
  });

  it.each(['0', '-1', 'all'])('takes no page size of %s', (limit) => {
    expect(RosterQuery.safeParse({ limit }).success).toBe(false);
  });
});

describe('the roster in the other messages', () => {
  const launch = {
    issuer: 'https://lms.example.test',
    clientId: 'client-1',
    deploymentId: 'deployment-1',
    subject: 's-1',
    nonce: 'nonce-1',
    jti: 'jti-1',
    targetLinkUri: 'https://tool.example.test/launch',
    resourceLink: { id: 'course-1' },
    context,
    roles: [],
    documentTarget: 'window' as const,
  };

  it('is in a launch only when the tool may read it', () => {
    const now = new Date();
    expect(resourceLinkClaims(launch, now)).not.toHaveProperty([CLAIMS.roster]);
    expect(resourceLinkClaims({ ...launch, roster: URL }, now)[CLAIMS.roster]).toEqual({
      context_memberships_url: URL,
      service_versions: ['2.0'],
    });
  });

  it('can be asked for with a token request', () => {
    const asked = readTokenRequest({
      grant_type: 'client_credentials',
      client_assertion_type: CLIENT_ASSERTION_TYPE,
      client_assertion: 'a.b.c',
      scope: ROSTER_SCOPE,
    });
    expect(asked).toMatchObject({ ok: true, scopes: [ROSTER_SCOPE] });
  });
});
