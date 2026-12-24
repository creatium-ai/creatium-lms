import { type ItemContentInput, type LibraryContentInput } from '@open-lms/contracts';
import { type LinkShown } from '@open-lms/db';

type SentLink = Pick<
  Extract<ItemContentInput, { kind: 'link' }>,
  'activity' | 'openIn' | 'mayRecord'
>;

const pick = ({ activity, openIn, mayRecord }: SentLink): LinkShown => ({
  activity,
  openIn,
  mayRecord,
});

/** What an item's link is, and where it opens, as an author sent it. */
export const linkShown = (content: ItemContentInput | LibraryContentInput): LinkShown =>
  content.kind === 'link' ? pick(content) : {};

/** The same as it is answered: only what a plain web page in a new tab does not have. */
export const toLinkShown = ({ activity, openIn, mayRecord }: LinkShown): SentLink => ({
  ...(activity ? { activity } : {}),
  ...(openIn === 'frame' ? { openIn } : {}),
  ...(mayRecord ? { mayRecord } : {}),
});
