import type { ClientBase } from 'pg';

/**
 * For the pool: what each connection is told first. Postgres compiles a statement that it thinks is
 * long, which takes it a second or more. Whether a lesson is open asks a lot and reads a few rows,
 * so it looks long and never is.
 */
export const onConnect = async (client: ClientBase): Promise<void> => {
  await client.query('set jit = off');
};
