import { createServer, type IncomingMessage } from 'node:http';
import { type AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';

export const FAKE_CLIENT = { id: 'fake-client.example.test', secret: 'not-a-real-secret' };

/** An invented Google on this machine. It knows nobody, and says what a test tells it to say. */
export interface FakeGoogle {
  origin: string;
  /** The claims of the next ID token, on top of right ones. Undefined takes one out. */
  claims: Record<string, unknown>;
  /** Every form the token address was sent. */
  asked: Record<string, string>[];
  /** Answers the token address with this status in place of a token. */
  failing?: number;
  /** Answers the address of the keys with this status. */
  failingKeys?: number;
  /** Signs with a key that is not in the published ones. */
  strangeKey?: boolean;
  close: () => Promise<void>;
}

async function read(req: IncomingMessage): Promise<Record<string, string>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()));
}

export async function startFakeGoogle(): Promise<FakeGoogle> {
  const [ours, strange] = await Promise.all([generateKeyPair('RS256'), generateKeyPair('RS256')]);
  const keys = { keys: [{ ...(await exportJWK(ours.publicKey)), kid: 'one', alg: 'RS256' }] };
  const fake: FakeGoogle = { origin: '', claims: {}, asked: [], close: async () => undefined };
  const idToken = () => {
    const now = Math.floor(Date.now() / 1000);
    const right = { iss: fake.origin, aud: FAKE_CLIENT.id, iat: now, exp: now + 3600 };
    return new SignJWT({ ...right, ...fake.claims } as JWTPayload)
      .setProtectedHeader({ alg: 'RS256', kid: 'one' })
      .sign((fake.strangeKey ? strange : ours).privateKey);
  };
  const server = createServer((req, res) => {
    const send = (status: number, body: unknown) =>
      res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (req.url === '/certs') {
      send(fake.failingKeys ?? 200, fake.failingKeys ? {} : keys);
      return;
    }
    void read(req).then(async (form) => {
      fake.asked.push(form);
      if (fake.failing) {
        send(fake.failing, { error: 'invalid_grant' });
      } else {
        send(200, { id_token: await idToken(), access_token: 'never kept' });
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  fake.origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  fake.close = () =>
    new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return fake;
}
