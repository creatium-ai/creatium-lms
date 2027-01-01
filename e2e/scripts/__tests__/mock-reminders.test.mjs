// The mock must answer a change of the reminders as the real API does (see
// apps/api/src/routes/__tests__/reminders.integration.test.ts and the settings of the reminders in
// packages/db), or the journeys on that page prove nothing about the order of the days, or about a
// page that was opened earlier.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REMINDER_ROUTES } from '../../mock-api/reminders.ts';

const OFF = {
  ...{ enabled: false, managers: false, completions: false },
  ...{ daysBefore: [7, 1], daysAfter: [1, 7] },
};
const ON = { ...OFF, enabled: true };

function install(state = { mail: 'sent' }) {
  const call = (method, body) =>
    REMINDER_ROUTES.find((one) => one.method === method).run({ state, body });
  return {
    save: (to, was) => call('PUT', { ...to, was }),
    read: () => {
      const { enabled, managers, completions, daysBefore, daysAfter } = call('GET').body;
      return { enabled, managers, completions, daysBefore, daysAfter };
    },
  };
}

test('the days are kept in the order in which they come', () => {
  const reminders = install();
  const ticked = { ...ON, daysBefore: [7, 1, 14], daysAfter: [7, 1] };
  assert.equal(reminders.save(ticked, OFF).status, 200);
  assert.deepEqual(reminders.read(), { ...ON, daysBefore: [14, 7, 1] });
});

test('what the page saw is the same in whatever order', () => {
  const reminders = install();
  reminders.save(ON);
  const was = { ...ON, daysBefore: [1, 7], daysAfter: [7, 1] };
  assert.equal(reminders.save({ ...ON, daysAfter: [1] }, was).status, 200);
});

test('a page opened earlier is refused, unless it wants what is there already', () => {
  const reminders = install();
  reminders.save(ON);
  const late = reminders.save({ ...ON, daysAfter: [1] }, OFF);
  assert.equal(late.status, 409);
  assert.deepEqual(
    late.body.error.details.map(({ path }) => path),
    ['was'],
  );
  assert.deepEqual(reminders.read(), ON);
  assert.equal(reminders.save(ON, OFF).status, 200);
  assert.deepEqual(reminders.read(), ON);
});

test('a stale page cannot turn weekly emails back on after a manager setting changes', () => {
  const reminders = install();
  const weekly = { ...ON, managers: true };
  assert.deepEqual(reminders.read(), OFF);
  assert.equal(reminders.save(weekly, OFF).status, 200);
  assert.deepEqual(reminders.read(), weekly);
  assert.equal(reminders.save(ON, weekly).status, 200);
  assert.equal(reminders.save({ ...weekly, daysAfter: [1] }, weekly).status, 409);
  assert.deepEqual(reminders.read(), ON);
});

test('weekly email can be stopped while mail is unavailable', () => {
  const weekly = { ...ON, managers: true };
  const reminders = install({ mail: 'not_configured', reminders: weekly });
  assert.equal(reminders.save({ ...ON, daysAfter: [1] }, weekly).status, 409);
  assert.equal(reminders.save(ON, weekly).status, 200);
  assert.equal(reminders.save(ON, weekly).status, 200);
  assert.equal(reminders.save(weekly, ON).status, 409);
  assert.deepEqual(reminders.read(), ON);
});

test('the email about who finished is a choice of its own, also while mail is unavailable', () => {
  const both = { ...ON, managers: true, completions: true };
  const reminders = install({ mail: 'not_configured', reminders: both });
  const late = { ...both, completions: false };
  assert.equal(reminders.save(late, both).status, 200);
  assert.deepEqual(reminders.read(), late);
  assert.equal(reminders.save(both, late).status, 409);
  assert.equal(reminders.save({ ...ON, completions: true }, late).status, 409);
  assert.equal(reminders.save(ON, late).status, 200);
});
