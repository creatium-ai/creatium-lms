import {
  MAX_LIST_DEPTH,
  type PageCheckItem,
  type PageList,
  type PageListItem,
  type PageParagraph,
} from '@open-lms/contracts';
import type { EditorNode } from './clean-doc';

type LineOf = (node: EditorNode) => PageParagraph;
type Parts = PageListItem['content'];

const LISTS = ['bulletList', 'orderedList', 'taskList'];
export const isList = ({ type = '' }: EditorNode): boolean => LISTS.includes(type);

interface Item {
  checked: boolean;
  content: Parts;
}

/** The items of a list. What is in a list too deep to keep comes up into the one around it. */
function itemsOf({ content = [] }: EditorNode, lineOf: LineOf, depth: number): Item[] {
  return content.flatMap((item) => {
    const parts = item.content ?? [];
    const kept = parts.flatMap((part): Parts => {
      if (!isList(part)) {
        return [lineOf(part)];
      }
      return depth > 1 ? [listOf(part, lineOf, depth - 1)] : [];
    });
    const raised =
      depth > 1 ? [] : parts.filter(isList).flatMap((part) => itemsOf(part, lineOf, depth));
    const own: Parts = kept.length > 0 ? kept : [{ type: 'paragraph' }];
    return [{ checked: item.attrs?.checked === true, content: own }, ...raised];
  });
}

const plain = ({ content }: Item): PageListItem => ({ type: 'listItem', content });
const check = ({ checked, content }: Item): PageCheckItem => ({
  type: 'taskItem',
  attrs: { checked },
  content,
});

export function listOf(node: EditorNode, lineOf: LineOf, depth = MAX_LIST_DEPTH): PageList {
  const items = itemsOf(node, lineOf, depth);
  if (node.type === 'taskList') {
    return { type: 'taskList', content: items.map(check) };
  }
  const type = node.type === 'orderedList' ? 'orderedList' : 'bulletList';
  return { type, content: items.map(plain) };
}
