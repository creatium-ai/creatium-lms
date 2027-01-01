import { describe, expect, it } from 'vitest';
import { type AuthenticatedLaunch } from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { launchFor, personFor, rolesFor } from '../claims.js';

const launch = (allowedFields: AuthenticatedLaunch['allowedFields']): AuthenticatedLaunch => ({
  launchId: crypto.randomUUID(),
  organisationId: crypto.randomUUID(),
  toolId: crypto.randomUUID(),
  userId: crypto.randomUUID(),
  attemptId: crypto.randomUUID(),
  clientId: crypto.randomUUID(),
  deploymentId: crypto.randomUUID(),
  subject: crypto.randomUUID(),
  targetLinkUri: 'https://tool.example.test/launch',
  custom: { level: 'two' },
  allowedFields,
  roster: 'off',
  courseId: crypto.randomUUID(),
  itemId: null,
  courseTitle: 'Coached practice',
  resourceTitle: 'Coached practice',
  lineItemId: crypto.randomUUID(),
  displayName: 'Ada Lane',
  email: 'ada@example.test',
  givenName: 'Ada',
  familyName: 'Lane',
});

describe('what a tool learns about the person', () => {
  it('is nothing but the subject by default', () => {
    expect(personFor(launch([]), 'connected')).toEqual({});
    expect(rolesFor(launch([]), 'connected')).toEqual([]);
  });

  it('is each field the admin allowed, on a connected install', () => {
    expect(personFor(launch(['name']), 'connected')).toEqual({
      name: 'Ada Lane',
      givenName: 'Ada',
      familyName: 'Lane',
    });
    expect(personFor(launch(['email']), 'connected')).toEqual({ email: 'ada@example.test' });
    expect(rolesFor(launch(['roles']), 'connected')).toEqual([lti.LEARNER_ROLE]);
  });

  it('is nothing on an internal-only install, whatever the tool may have', () => {
    const all = launch(['name', 'email', 'roles']);
    expect(personFor(all, 'internal-only')).toEqual({});
    expect(rolesFor(all, 'internal-only')).toEqual([]);
  });

  it('builds a name from the given and family names when there is no display name', () => {
    const person = personFor({ ...launch(['name']), displayName: null }, 'connected');
    expect(person.name).toBe('Ada Lane');
  });
});

describe('the launch the id_token states', () => {
  const addresses = {
    issuer: 'https://lms.example.test',
    lineItems: 'https://lms.example.test/lti/line-items',
    lineItem: 'https://lms.example.test/lti/line-items/1',
    roster: 'https://lms.example.test/lti/contexts/1/memberships',
  };

  it('uses the course as context and resource link, with the tool’s custom values', () => {
    const given = launch([]);
    const stated = launchFor(given, 'nonce-1', addresses, 'connected');
    expect(stated).toMatchObject({
      subject: given.subject,
      nonce: 'nonce-1',
      resourceLink: { id: given.courseId, title: 'Coached practice' },
      context: { id: given.courseId },
      custom: { level: 'two' },
      // The web app opens a tool in a tab of its own, never in a frame.
      documentTarget: 'window',
      grades: { scope: lti.SUPPORTED_SCOPES, lineItem: addresses.lineItem },
    });
    expect(stated.jti).not.toBe(launchFor(given, 'nonce-1', addresses, 'connected').jti);
  });

  it.each([
    ['off', 'connected', undefined],
    ['names', 'connected', addresses.roster],
    ['emails', 'connected', addresses.roster],
    ['emails', 'internal-only', undefined],
  ] as const)('says where people are read: %s on an install %s', (roster, mode, expected) => {
    const given = { ...launch([]), roster };
    expect(launchFor(given, 'nonce-1', addresses, mode).roster).toBe(expected);
  });

  it('names a lesson as what was opened, in its course', () => {
    const lesson = { itemId: crypto.randomUUID(), resourceTitle: 'First practice call' };
    const given = { ...launch([]), ...lesson };
    expect(launchFor(given, 'nonce-1', addresses, 'connected')).toMatchObject({
      resourceLink: { id: lesson.itemId, title: 'First practice call' },
      context: { id: given.courseId, title: 'Coached practice' },
    });
  });
});
