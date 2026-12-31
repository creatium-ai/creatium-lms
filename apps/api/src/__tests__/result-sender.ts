import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { resultSenders, type ResultSenders } from '../modules/context/result-senders.js';

const KEY_ID = 'far-end-1';

export interface Signing {
  /** The packet's `resultUrl`. */
  resultUrl: string;
  /** The packet's `attemptId`. */
  launchId: string;
  target: string;
  score?: unknown;
  issuer?: string;
  typ?: string;
  issuedAt?: number;
  /** Null for a result without `exp`. */
  lifetime?: number | null;
  keyId?: string;
}

export interface FarEnd {
  senders: ResultSenders;
  /** Signs a result the way the server of a coach, roleplay or assessment does. */
  sign: (what: Signing) => Promise<string>;
  /** The addresses its keys were asked for. */
  asked: string[];
}

/** The server behind one origin, with its own key, trusted by the settings unless told otherwise. */
export async function farEnd(origin: string, setting = origin): Promise<FarEnd> {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const jwks = { keys: [{ ...(await exportJWK(publicKey)), kid: KEY_ID, alg: 'ES256' }] };
  const asked: string[] = [];
  const serve = async (url: string | URL | Request) => {
    asked.push(String(url));
    return Response.json(jwks);
  };
  const sign = (what: Signing) => {
    const { typ = 'lms-result+jwt', issuer = origin, lifetime = 300, keyId = KEY_ID } = what;
    const { issuedAt = Math.floor(Date.now() / 1000) } = what;
    const jwt = new SignJWT({ tgt: what.target, score: what.score })
      .setProtectedHeader({ alg: 'ES256', kid: keyId, typ })
      .setIssuer(issuer)
      .setAudience(what.resultUrl)
      .setJti(what.launchId)
      .setIssuedAt(issuedAt);
    if (lifetime !== null) {
      jwt.setExpirationTime(issuedAt + lifetime);
    }
    return jwt.sign(privateKey);
  };
  return { senders: resultSenders({ LAUNCH_RESULT_SENDERS: setting }, serve), sign, asked };
}
