import type { ShellEntry, ShellGroup } from '../_ui/shell-model';
import { ACCOUNT_PATH, CONNECT_PATH } from '../_menu/settings-entries';
import { MOST_HITS, type Hit, type HitGroup } from './types';

const ACCENTS = /\p{M}/gu;
const plain = (text: string): string => text.normalize('NFD').replace(ACCENTS, '').toLowerCase();

/** Every word typed starts a word of the text. */
function startsIn(text: string, typed: readonly string[]): boolean {
  const words = plain(text).split(/[^\p{L}\p{N}]+/u);
  return typed.every((word) => words.some((known) => known.startsWith(word)));
}

/** From the picture of the person, so the menu does not have them. */
const OWN_PAGES: readonly Hit[] = [
  { id: 'account', title: 'Your account', href: ACCOUNT_PATH },
  { id: 'connect', title: 'Claude and ChatGPT', note: 'Your own', href: CONNECT_PATH },
];

const toHit = ({ key, label, path }: ShellEntry, section?: string): Hit => ({
  id: key,
  title: label,
  ...(section ? { note: section } : {}),
  href: path,
});

/**
 * The pages of this person's own menu with these words. Nobody has to be asked: the menu holds
 * only what they may open. A page named so comes before one that is only described so.
 */
export function findPages(groups: readonly ShellGroup[], text: string): HitGroup {
  const typed = plain(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
  const pages = groups
    .flatMap(({ entries }) => [...entries])
    .flatMap((entry) => [
      { hit: toHit(entry), summary: entry.summary },
      ...(entry.pages ?? []).map((page) => ({
        hit: toHit(page, entry.label),
        summary: page.summary,
      })),
    ])
    .concat(OWN_PAGES.map((hit) => ({ hit, summary: '' })));
  const named = pages.filter(({ hit }) => startsIn(hit.title, typed));
  const described = pages.filter((page) => !named.includes(page) && startsIn(page.summary, typed));
  const hits = typed.length === 0 ? [] : [...named, ...described].map(({ hit }) => hit);
  return { kind: 'pages', hits: hits.slice(0, MOST_HITS), more: null };
}
