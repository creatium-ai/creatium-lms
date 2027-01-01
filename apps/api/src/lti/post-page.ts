import { type Response } from 'express';
import { lti } from '@open-lms/standards';
import { type LtiContext } from './context.js';

/** A page that the browser posts on by itself. */
export async function postPage(
  ctx: LtiContext,
  res: Response,
  action: string,
  fields: Record<string, string>,
) {
  const page = await lti.formPostPage({
    action,
    fields,
    frameAncestors: ctx.settings.frameAncestors,
  });
  res.status(200).set(page.headers).set('Content-Security-Policy', page.contentSecurityPolicy);
  res.type('html').send(page.html);
}

// The tool's state goes back as it came, and is left out when it sent none.
export const withState = (fields: Record<string, string>, state: string | undefined) =>
  state === undefined ? fields : { ...fields, state };
