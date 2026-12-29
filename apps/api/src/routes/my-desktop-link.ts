import {
  CompanySlug,
  DesktopLinkAccess,
  DesktopLinkChoice,
  DesktopLinkResult,
} from '@open-lms/contracts';
import { desktopLinkFor, type Database } from '@open-lms/db';
import { z } from 'zod';
import { type Principal } from '../auth/principal.js';
import { signInOf } from '../auth/signed-in-at.js';
import { type SendSetup } from '../course-emails/can-send.js';
import { hasDesktopRelease } from '../desktop-release.js';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';
import { companyAddressesOn } from '../invites/company-look.js';
import { desktopLinkMessage } from '../mail/desktop-link.js';

const mine = { path: '/me/desktop-link', access: 'signed-in', query: z.strictObject({}) } as const;

function verifiedAccount(principal: Principal) {
  const account = signInOf(principal);
  if (
    !account?.email ||
    account.email.toLowerCase() !== principal.email.toLowerCase() ||
    !z.email().safeParse(principal.email).success
  ) {
    return null;
  }
  return account;
}

async function destination(db: Database, setup: SendSetup, principal: Principal) {
  const account = verifiedAccount(principal);
  if (!account || !setup.webOrigin || !setup.mailer.configured || !hasDesktopRelease()) {
    return null;
  }
  const company = await desktopLinkFor(db, principal, account.subject);
  if (!company) {
    return null;
  }
  const addressed = companyAddressesOn();
  if (addressed && !CompanySlug.safeParse(company.slug).success) {
    return null;
  }
  return {
    origin: setup.webOrigin,
    address: addressed ? company.slug : null,
    subject: account.subject,
    admin: principal.permissions.includes('platform.manage'),
    learner: company.learner,
  };
}

export function registerMyDesktopLinkRoutes(api: Api, db: () => Database, setup: SendSetup): void {
  // One allowance for a sign-in account across all its companies and both pages.
  const attempts = attemptCap({ most: 3, windowMs: 60 * 60_000 });
  api.route({
    ...mine,
    method: 'get',
    response: DesktopLinkAccess,
    handler: async ({ principal }) => {
      const target = await destination(db(), setup, principal);
      return { admin: !!target?.admin, learner: !!target?.learner };
    },
  });

  api.route({
    ...mine,
    method: 'post',
    body: DesktopLinkChoice,
    response: DesktopLinkResult,
    errors: ['not_found', 'too_many_requests'],
    handler: async ({ principal, body }) => {
      const target = await destination(db(), setup, principal);
      if (!target || !(body.admin ? target.admin : target.learner)) {
        throw new ApiError('not_found', 'Email is unavailable for this downloads page.');
      }
      if (!attempts.take(target.subject)) {
        throw new ApiError('too_many_requests', 'Try again later.', undefined, {
          retryAfterMs: attempts.waitMs(target.subject),
        });
      }
      const path = body.admin ? '/admin/settings/general/desktop' : '/settings/desktop';
      const page = new URL(path, target.origin);
      if (target.address) {
        page.searchParams.set('address', target.address);
      }
      const result = await setup.mailer.send(desktopLinkMessage(principal.email, page.href));
      return { sent: result.outcome === 'sent' };
    },
  });
}
