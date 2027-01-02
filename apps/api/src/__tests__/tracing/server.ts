// A real process with the preload of the API, because only that patches Express and Node's HTTP.
import { once } from 'node:events';
import { type AddressInfo } from 'node:net';
import { DrizzleQueryError } from 'drizzle-orm';
import { endTracing } from '../../instrument.js';
import { tracedRound } from '../../jobs/round.js';

const { default: express } = await import('express');

/** What a failed query says: its values, and the row that was in the way. */
const failedQuery = () =>
  new DrizzleQueryError(
    'insert into "users" ("email") values ($1)',
    ['ada@example.test'],
    Object.assign(new Error('Key (email)=(ada@example.test) already exists.'), { code: '23505' }),
  );

const app = express();
app.get('/people/:id', (_req, res) => void res.json({ ok: true }));
app.get('/fails', () => {
  throw failedQuery();
});
app.use(
  (
    _err: unknown,
    _req: unknown,
    res: { status: (code: number) => { end: () => void } },
    _next: unknown,
  ) => res.status(500).end(),
);
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
await tracedRound('old-mail', async () => ({ succeeded: 2, failed: 1 }))();
await tracedRound('mail', () => Promise.reject(failedQuery()))().catch(() => undefined);

process.on('message', () => {
  server.closeAllConnections();
  server.close();
  void endTracing().then(() => {
    process.send?.('ended');
    process.disconnect();
  });
});
process.send?.((server.address() as AddressInfo).port);
