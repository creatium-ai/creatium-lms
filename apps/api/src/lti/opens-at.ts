import { type LtiContext } from './context.js';

/** A launch hands over a signed token, so it goes to https, unless the install allows http. */
export const mayOpenAt =
  (lti: () => LtiContext) =>
  (url: string): boolean =>
    new URL(url).protocol !== 'http:' || lti().settings.allowHttpTools;
