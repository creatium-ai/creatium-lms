'use client';
import { bookDoc, chaptersOf, numbered, type Chapter, type PageDoc } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { newId } from '../../../../_ui/new-id';

export function newChapter(content: Chapter['content'] = []): Chapter {
  return { id: newId().replaceAll('-', ''), title: 'New chapter', level: 1, content };
}

function useEntries(start: PageDoc, save: (doc: PageDoc) => void) {
  const [entries, setEntries] = useState(() => chaptersOf(start));
  const [id, setId] = useState(entries[0]?.id);
  const [message, announce] = useState('');
  const select = (next?: string, note = '') => {
    setId(next);
    announce(note);
  };
  const plain = useRef(start);
  const latest = useRef(entries);
  const replace = (next: Chapter[]) => {
    latest.current = next;
    setEntries(next);
  };
  const load = (doc: PageDoc, copy: boolean): PageDoc => {
    const next = chaptersOf(doc);
    const chosen = next.find((entry) => entry.id === id) ?? next[0];
    plain.current = doc;
    replace(next);
    if (copy) {
      save(doc);
    }
    select(chosen?.id);
    return chosen ? { type: 'doc', content: chosen.content } : doc;
  };
  return { entries, plain, latest, replace, id, select, message, load };
}

export function useBook(start: PageDoc, save: (doc: PageDoc) => void) {
  const { entries, plain, latest, replace, id, select, message, load } = useEntries(start, save);
  const focus = useRef<'entry' | 'title' | null>(null);
  const current = entries.find((entry) => entry.id === id);
  const change = (next: Chapter[], chosen?: string, where: 'entry' | 'title' | null = null) => {
    replace(next);
    save(bookDoc(next));
    if (chosen) {
      focus.current = where;
      const entry = numbered(next).find((e) => e.id === chosen)!;
      select(chosen, entry.title + ', now ' + entry.number);
    }
  };
  const write = (doc: PageDoc) => {
    if (!id) {
      plain.current = doc;
      save(doc);
    } else {
      change(latest.current.map((e) => (e.id === id ? { ...e, content: doc.content } : e)));
    }
  };
  const convert = () => {
    const first = newChapter(plain.current.content);
    change([first], first.id, 'title');
  };
  const page: PageDoc = current ? { type: 'doc', content: current.content } : start;
  const book = { entries, current, change, select, convert, message, focus };
  return { start: page, write, book, load };
}
export type EditingBook = ReturnType<typeof useBook>['book'];
