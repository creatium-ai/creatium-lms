import { createHash } from 'node:crypto';
import { type SurveySettings } from './settings.js';

/** The same digest for the same ordered form, regardless of the database's JSON key order. */
export function reviewOf({ withNames, questions }: Omit<SurveySettings, 'enabled'>): string {
  const ordered = questions.map(({ id, kind, text, options }) => [
    id,
    kind,
    text,
    options.map((option) => [option.id, option.text]),
  ]);
  return createHash('sha256')
    .update(JSON.stringify([withNames, ordered]))
    .digest('hex');
}
