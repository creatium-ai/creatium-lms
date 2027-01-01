import { createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { expect, it } from 'vitest';
import { verifyClientAssertion } from '../assertion.js';
import { finishedScore, scoresUrl, scoreTokenForm } from '../send-score.js';
import { AGS_SCOPES } from '../vocabulary.js';

const now = new Date('2026-12-01T10:00:00Z');

it('asks for leave to send scores, and for nothing else', async () => {
  const pair = await generateKeyPair('RS256');
  const tokenUrl = 'https://campus.example.org/token';
  const asked = { clientId: 'our-client', tokenUrl, privateKey: pair.privateKey, kid: 'k', now };
  const form = new URLSearchParams(await scoreTokenForm(asked));
  const keys = createLocalJWKSet({
    keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k', alg: 'RS256' }],
  });
  const check = { clientId: 'our-client', tokenUrl, keys, now };
  expect(await verifyClientAssertion(form.get('client_assertion') ?? '', check)).toMatchObject({
    ok: true,
  });
  expect(form.get('scope')).toBe(AGS_SCOPES.score);
});

it.each([
  ['https://campus.example.org/lines/7', 'https://campus.example.org/lines/7/scores'],
  ['https://campus.example.org/lines/7?type=2', 'https://campus.example.org/lines/7/scores?type=2'],
])('sends a score for %s to its scores', (line, scores) => {
  expect(scoresUrl(line)).toBe(scores);
});

it('sends a grade out of 100, and no number for a course that has none', () => {
  expect(finishedScore('person-7', 82.5, now)).toMatchObject({
    userId: 'person-7',
    scoreGiven: 82.5,
    scoreMaximum: 100,
    gradingProgress: 'FullyGraded',
  });
  expect(finishedScore('person-7', null, now)).toEqual({
    userId: 'person-7',
    timestamp: now.toISOString(),
    activityProgress: 'Completed',
    gradingProgress: 'NotReady',
  });
});
