// The mock must answer a change of the reminders as the real API does (see
// apps/api/src/routes/__tests__/reminders.integration.test.ts and the settings of the reminders in
// packages/db), or the journeys on that page prove nothing about the order of the days, or about a
// page that was opened earlier.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REMINDER_ROUTES } from '../../mock-api/reminders.ts';

const OFF = { enabled: false, daysBefore: [7, 1], daysAfter: [1, 7] };
const ON = { ...OFF, enabled: true };

function install() {
  const state = { mail: 'sent' };
  const call = (method, body) =>
    REMINDER_ROUTES.find((one) => one.method === method).run({ state, body });
  return {
    save: (to, was) => call('PUT', { ...to, was }),
    read: () => {
      const { enabled, daysBefore, daysAfter } = call('GET').body;
      return { enabled, daysBefore, daysAfter };
    },
  };
}

test('the days are kept in the order in which they come', () => {
  const reminders = install();
  const ticked = { enabled: true, daysBefore: [7, 1, 14], daysAfter: [7, 1] };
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
