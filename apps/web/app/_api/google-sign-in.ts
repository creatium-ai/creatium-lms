import 'server-only';
import {
  GoogleCompanyResponse,
  GoogleSignInResponse,
  GoogleSignInStatus,
  type GoogleCompanyBody,
  type GoogleSignInBody,
} from '@open-lms/contracts';
import { apiBaseUrl } from '../_auth/session';
import { askPublic } from './ask-public';
import { readAnswer } from './call';

const PATH = '/google-sign-in';
// A page waits for this, so it gives up sooner than signing in does.
const TIMEOUT_MS = 4000;

/** Null while Google sign-in is off, and when the API does not answer. */
export async function readGoogle(): Promise<GoogleSignInStatus | null> {
  const base = apiBaseUrl();
  if (base === null) {
    return null;
  }
  try {
    const response = await fetch(base + PATH, {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer = await readAnswer(response, GoogleSignInStatus);
    return answer.ok ? answer.data : null;
  } catch {
    return null;
  }
}

export const askGoogle = (body: GoogleSignInBody) => askPublic(PATH, GoogleSignInResponse, body);

export const askGoogleCompany = (body: GoogleCompanyBody) =>
  askPublic(`${PATH}/company`, GoogleCompanyResponse, body);
