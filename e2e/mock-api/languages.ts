// The language of the pages: what the person chose, and what their company did.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AppLanguage, MyLanguageBody, type MyLanguage } from '@open-lms/contracts';
import { failure } from './answers.ts';
import { permissionsNow, readJson, send, tokenOf } from './people.ts';

const chosen = new Map<string, MyLanguage>();
const languageOf = (token: string): MyLanguage => chosen.get(token) ?? { own: null, company: null };

export async function answerMyLanguage(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const token = tokenOf(req);
  if (token === '') {
    return send(res, failure('unauthenticated'));
  }
  if (req.method === 'PUT') {
    const body = MyLanguageBody.safeParse(await readJson(req));
    if (!body.success) {
      return send(res, failure('validation_failed'));
    }
    chosen.set(token, { ...languageOf(token), own: body.data.language });
  }
  send(res, { status: 200, body: languageOf(token) });
}

/** In the mock each token is a company of its own here. */
export async function answerCompanyLanguage(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const token = tokenOf(req);
  if (!permissionsNow(token).includes('platform.manage')) {
    return send(res, failure('forbidden'));
  }
  const { language } = (await readJson(req)) as { language?: unknown };
  const company = AppLanguage.safeParse(language);
  if (!company.success) {
    return send(res, failure('validation_failed'));
  }
  chosen.set(token, { ...languageOf(token), company: company.data });
  send(res, { status: 200, body: languageOf(token) });
}
