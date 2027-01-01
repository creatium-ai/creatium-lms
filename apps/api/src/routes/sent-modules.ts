import { type SavedItem, type SavedModule } from '@open-lms/contracts';
import { type SentCopy, type SentItem, type SentModule } from '@open-lms/db';
import { sentOpening } from './lesson-opening.js';
import { sentOpensFor } from './people-rules.js';
import { toItemContent } from './sent-item-content.js';

// The database writes ids in lower case, and here they are compared as text.
const known = (id: string | undefined) => (id === undefined ? {} : { id: id.toLowerCase() });

const toSentItem = ({ id, title = '', description, content, ...marks }: SavedItem): SentItem => ({
  ...known(id),
  optional: marks.optional,
  hidden: marks.hidden,
  ...sentOpening(marks.opens),
  ...sentOpensFor(marks.opensFor),
  textAbove: marks.textAbove,
  title,
  description: description || null,
  ...(content ? { content: toItemContent(content) } : {}),
});

const toSentCopy = (
  libraryItemId: string,
  { title, description, optional, hidden, opens, opensFor, textAbove }: SavedItem,
): SentCopy => ({
  optional,
  hidden,
  ...sentOpening(opens),
  ...sentOpensFor(opensFor),
  textAbove,
  libraryItemId: libraryItemId.toLowerCase(),
  ...(title === undefined ? {} : { title }),
  ...(description === undefined ? {} : { description: description || null }),
});

export const toSentModule = ({
  id,
  title,
  hidden,
  opens,
  opensFor,
  textBelow,
  items,
}: SavedModule): SentModule => ({
  ...known(id),
  title,
  hidden,
  ...sentOpening(opens),
  ...sentOpensFor(opensFor),
  textBelow,
  items: items.map((item) =>
    item.libraryItemId ? toSentCopy(item.libraryItemId, item) : toSentItem(item),
  ),
});
