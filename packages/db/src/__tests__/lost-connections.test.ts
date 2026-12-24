import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { createDb, ping } from '../index.js';

const NOWHERE = 'postgres://lms:not-a-password@127.0.0.1:1/lms';
const LOST = new Error('terminating connection due to administrator command');

it('outlives an idle connection that the database ends', () => {
  const { $client: pool } = createDb(NOWHERE);
  expect(() => pool.emit('error', LOST)).not.toThrow();
});

it('outlives a connection that ends while it is in use, and tells of it once', () => {
  const onLost = vi.fn();
  const { $client: pool } = createDb(NOWHERE, onLost);
  const inUse = new EventEmitter();
  pool.emit('connect', inUse);

  expect(() => inUse.emit('error', LOST)).not.toThrow();
  expect(() => inUse.emit('error', new Error('Connection terminated'))).not.toThrow();
  expect(onLost.mock.calls).toEqual([[LOST]]);
});

it('says that the database does not answer while it is away', async () => {
  expect(await ping(createDb(NOWHERE))).toBe(false);
});
