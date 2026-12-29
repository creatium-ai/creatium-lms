import type { UpdateLibraryItemBody } from '@open-lms/contracts';
import { typedLength } from '../../_form/length';
import { linkValuesOf, ruleOf } from '../../_form/link-shown';
import type { LinkedContent } from '../copy';
import { checkItem, EMPTY_ITEM, type ItemErrors, type ItemValues } from '../item-form';

/** An item of a type this build knows, as it is in the library. */
export interface EditableItem {
  title: string;
  description: string | null;
  content: LinkedContent;
}

function contentValues(content: LinkedContent): Partial<ItemValues> {
  switch (content.kind) {
    case 'link':
      return linkValuesOf(content);
    case 'video':
      return typedLength(content.durationSeconds);
    default:
      return { targetId: content.targetId };
  }
}

/** What is saved as the form shows it, to change it. */
export const itemValuesOf = ({ title, description, content }: EditableItem): ItemValues => ({
  ...EMPTY_ITEM,
  kind: content.kind,
  title,
  description: description ?? '',
  url: content.url ?? '',
  ...contentValues(content),
});

type NewContent = NonNullable<UpdateLibraryItemBody['content']>;

/** Content is replaced as a whole, so what the form does not ask is sent as it was. */
function withKept(was: LinkedContent, next: NewContent): NewContent {
  if (was.kind === 'link' && next.kind === 'link') {
    const { completionRule } = was;
    const skillIds = next.skillIds ?? was.skillIds;
    return {
      ...next,
      ...(next.activity === 'assessment' && skillIds && { skillIds }),
      completionRule: ruleOf({ openIn: next.openIn ?? 'tab', completionRule }),
    };
  }
  return was.kind === 'video' && next.kind === 'video'
    ? { ...next, completionPercent: was.completionPercent }
    : next;
}

const CONTENT_FIELDS = [
  'kind',
  'url',
  'targetId',
  'minutes',
  'seconds',
  'activity',
  'openIn',
  'mayRecord',
] as const satisfies readonly (keyof ItemValues)[];

const isOtherContent = (was: ItemValues, now: ItemValues): boolean =>
  (now.skillIds !== undefined && (was.skillIds ?? []).join() !== now.skillIds.join()) ||
  CONTENT_FIELDS.some((field) => was[field] !== now[field]);

/** A null `body`: nothing changed, which the API would refuse to save. */
export type ItemEdit =
  { ok: true; body: UpdateLibraryItemBody | null } | { ok: false; errors: ItemErrors };

/** Only what the form changed of the item, so it undoes nothing another person changed meanwhile. */
export function changesOf(item: EditableItem, values: ItemValues): ItemEdit {
  const checked = checkItem(values);
  if (!checked.ok) {
    return checked;
  }
  const { title, description, content } = checked.body;
  const body: UpdateLibraryItemBody = {
    ...(title === item.title ? {} : { title }),
    ...(description === item.description ? {} : { description }),
    ...(isOtherContent(itemValuesOf(item), values)
      ? { content: withKept(item.content, content) }
      : {}),
  };
  return { ok: true, body: Object.keys(body).length > 0 ? body : null };
}
