import { MAX_JOIN_DOMAINS } from '@open-lms/contracts';

export const TITLE = 'Join with a work email';
export const LEAD =
  'People who confirm a work email can join as learners. Anyone with an invite should use it to get their assigned roles.';
export const SETUP =
  'Joining needs a company address, email delivery and local sign-in by email code. Ask the person who runs your LMS to check the setup.';
export const DNS =
  'To prove you control each domain, add a DNS TXT record with the value below. Its name is _lms-join, a period and the domain, such as';
export const RECORD = '_lms-join.example.org';
export const HINT = `Enter up to ${MAX_JOIN_DOMAINS} domains, one per line. List subdomains separately. Public email services are not allowed.`;
export const EFFECT =
  'Changes cancel unused join codes. Turning this off keeps your domains reserved. Remove a domain to release it.';
export const MESSAGE = {
  saved: 'Saved.',
  invalid:
    'Check the domain names. Enter each work domain once, and include at least one to turn this on.',
  dns: 'Check the DNS TXT record for each domain. If you just added it, wait a few minutes and try again.',
  claimed:
    'One of these domains is unavailable. Check the list or ask the person who runs your LMS.',
  conflict: 'Reload this page and check the latest settings before trying again.',
  wait: 'Too many DNS checks. Wait a minute, then try again.',
  failed: 'We could not confirm your changes. Reload this page to check before trying again.',
};
