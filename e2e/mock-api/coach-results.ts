// The result of a coach's session, from the coach's own server to the LMS: signed, and never by way
// of the learner's page. Both ends are played here, with a real signature between them.
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MOCK_API_PORT } from './personas.ts';

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const RESULT_PATH = new RegExp(`^/launch-results/(${ID})$`);
const PACKET = new RegExp(`^mock\\.(${ID})\\.packet$`);
const FINISH_PATH = '/__coach/finish';
const SCORE = 0.8;
const ISSUER = `http://127.0.0.1:${MOCK_API_PORT}`;

/** The score of each launch, as its coach signed it. */
export const signedScores = new Map<string, number>();

/** What the page is handed for a launch. The real one is signed too. */
export const packetFor = (launchId: string): string => `mock.${launchId}.packet`;

const encoded = (value: object): string => Buffer.from(JSON.stringify(value)).toString('base64url');
const es256 = { dsaEncoding: 'ieee-p1363' } as const;

function signedResult(launchId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const claims = { aud: `${ISSUER}/launch-results/${launchId}`, jti: launchId, score: SCORE };
  const header = { alg: 'ES256', typ: 'lms-result+jwt', kid: 'mock-coach' };
  const said = `${encoded(header)}.${encoded({ ...claims, iat: now, exp: now + 300 })}`;
  const signature = sign('sha256', Buffer.from(said), { key: privateKey, ...es256 });
  return `${said}.${signature.toString('base64url')}`;
}

/** The score in a result this coach signed for this launch; undefined for anything else. */
function scoreIn(result: string, launchId: string): number | undefined {
  const [header = '', claims = '', signature = ''] = result.split('.');
  const said = Buffer.from(`${header}.${claims}`);
  const key = { key: publicKey, ...es256 };
  if (!verify('sha256', said, key, Buffer.from(signature, 'base64url'))) {
    return undefined;
  }
  const { jti, score } = JSON.parse(Buffer.from(claims, 'base64url').toString()) as {
    jti: string;
    score: number;
  };
  return jti === launchId ? score : undefined;
}

async function textOf(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

// The coach's server: it takes no score from its page, only which launch it was.
async function finish(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const launchId = PACKET.exec(await textOf(req))?.[1];
  const sent =
    launchId !== undefined &&
    (await fetch(`${ISSUER}/launch-results/${launchId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ result: signedResult(launchId) }),
    }));
  res.writeHead(sent && sent.ok ? 204 : 400).end();
}

// The LMS: only the signature counts.
async function receive(req: IncomingMessage, res: ServerResponse, launchId: string) {
  let score: number | undefined;
  try {
    const { result } = JSON.parse(await textOf(req)) as { result: string };
    score = scoreIn(result, launchId);
  } catch {
    // Not a result at all, which is refused like one that is signed by nobody known.
  }
  if (score !== undefined) {
    signedScores.set(launchId, score);
  }
  res.writeHead(score === undefined ? 401 : 200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(score === undefined ? {} : { recorded: true }));
}

/** Answers both ends. False when the address is neither. */
export function answerResults(req: IncomingMessage, res: ServerResponse, url: URL): boolean {
  if (req.method !== 'POST') {
    return false;
  }
  const launchId = RESULT_PATH.exec(url.pathname)?.[1];
  if (launchId !== undefined) {
    void receive(req, res, launchId);
    return true;
  }
  if (url.pathname === FINISH_PATH) {
    void finish(req, res);
    return true;
  }
  return false;
}
