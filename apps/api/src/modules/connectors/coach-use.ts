import { type PersonalProvider } from '@open-lms/connectors';
import { type ConsentSource } from '@open-lms/contracts';
import { type CoachSource } from '@open-lms/db';
import { CONSENT_NOTICES } from '../context/consent-notices.js';
import { RECORD_RULES } from '../context/packet-rules.js';
import { type Connectors } from './settings.js';

/** The consents that cover what a provider reads. None for a calendar: meetings are never sent. */
function consentsOf({ kinds }: PersonalProvider): ConsentSource[] {
  const rules = RECORD_RULES.filter(({ kind }) => kinds.includes(kind));
  return [...new Set(rules.map(({ consent }) => consent))];
}

/** Whether a coach or roleplay can be given anything from it. */
export const isForCoaches = (provider: PersonalProvider): boolean =>
  consentsOf(provider).length > 0;

/** Every provider whose records one consent is for. */
export const providersFor = (connectors: Connectors | undefined, source: ConsentSource): string[] =>
  (connectors?.personal?.providers ?? [])
    .filter((one) => consentsOf(one).includes(source))
    .map(({ id }) => id);

/** What a yes to one provider covers, with the other providers that the same consent is for. */
export function coachSourcesOf(connectors: Connectors, id: string): CoachSource[] {
  const provider = connectors.personal?.providers.find((one) => one.id === id);
  return (provider ? consentsOf(provider) : []).map((source) => ({
    source,
    noticeVersion: CONSENT_NOTICES[source],
    providers: providersFor(connectors, source),
  }));
}
