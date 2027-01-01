import { CompanyLanguageBody, MyLanguage, MyLanguageBody } from '@open-lms/contracts';
import { findLanguages, saveCompanyLanguage, saveOwnLanguage, type Database } from '@open-lms/db';
import { type Principal } from '../auth/principal.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { actorOf, NO_SUCH_PERSON, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const MY_LANGUAGE_PATH = '/me/language';
const access = 'platform.manage';
const policy = peoplePolicy(access);

async function answer(db: Database, principal: Principal): Promise<MyLanguage> {
  const found = await findLanguages(db, principal);
  if (!found) {
    throw new ApiError('not_found', NO_SUCH_PERSON);
  }
  return MyLanguage.parse(found);
}

/** The caller's own. Whose language it is comes from the token. */
function registerMine(api: Api, db: () => Database): void {
  api.route({
    method: 'get',
    path: MY_LANGUAGE_PATH,
    access: 'signed-in',
    response: MyLanguage,
    errors: ['not_found'],
    handler: ({ principal }) => answer(db(), principal),
  });

  api.route({
    method: 'put',
    path: MY_LANGUAGE_PATH,
    access: 'signed-in',
    body: MyLanguageBody,
    response: MyLanguage,
    errors: ['not_found'],
    handler: async ({ principal, body, log }) => {
      await saveOwnLanguage(db(), principal, body.language);
      log({ level: 'info', msg: 'own language saved' });
      return answer(db(), principal);
    },
  });
}

/** The language of the pages: what each person chose, else what their company did. */
export function registerLanguageRoutes(api: Api, db: () => Database): void {
  registerMine(api, db);

  api.route({
    method: 'put',
    path: '/admin/language',
    access,
    body: CompanyLanguageBody,
    response: MyLanguage,
    errors: ['not_found'],
    handler: async ({ principal, requestId, body, log }) => {
      const actor = actorOf(principal, requestId);
      if (!(await saveCompanyLanguage(db(), actor, policy, body.language))) {
        throw refusalOf('not_allowed');
      }
      log({ level: 'info', msg: 'company language saved' });
      return answer(db(), principal);
    },
  });
}
