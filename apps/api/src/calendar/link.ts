import { type LinkSecret } from '../invites/link.js';

/**
 * The address a calendar app reads. `webOrigin` is the install's public address: the web app
 * passes the key on, so the API needs no address of its own.
 */
export const calendarUrl = (webOrigin: string, { value }: LinkSecret): string =>
  `${webOrigin}/learner-api/calendar/${value}.ics`;
