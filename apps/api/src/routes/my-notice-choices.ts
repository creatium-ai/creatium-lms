import { NoticeChoiceBody, NoticeChoices } from '@open-lms/contracts';
import { chooseNotice, noticeChoices, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { actorOf, refusalOf } from '../people/answer.js';

const PATH = '/me/notice-choices';

// Both routes act on the caller only: whose choice it is comes from the token, never from the input.
export function registerMyNoticeChoiceRoutes(api: Api, db: () => Database): void {
  /** The emails and phone alerts the caller gets, and which of them they turned off. */
  api.route({
    method: 'get',
    path: PATH,
    access: 'signed-in',
    response: NoticeChoices,
    handler: async ({ principal }) => ({ items: await noticeChoices(db(), principal) }),
  });

  /** The caller turns one of them on or off. What the company does not send stays off. */
  api.route({
    method: 'put',
    path: PATH,
    access: 'signed-in',
    body: NoticeChoiceBody,
    response: NoticeChoices,
    handler: async ({ principal, requestId, body, log }) => {
      const saved = await chooseNotice(db(), actorOf(principal, requestId), body);
      if (saved === 'deactivated') {
        throw refusalOf(saved);
      }
      log({ level: 'info', msg: 'notice choice saved', notice: body.notice, on: body.on });
      return { items: await noticeChoices(db(), principal) };
    },
  });
}
