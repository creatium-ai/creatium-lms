'use client';

import {
  CommunityText,
  CommunityTitle,
  MAX_COMMUNITY_TEXT,
  MAX_COMMUNITY_TITLE,
} from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { newId } from '../../_ui/new-id';
import { cleaned } from './words';

export interface Words {
  title: string;
  text: string;
}
const limit = (most: number): string => `Up to ${most.toLocaleString('en-US')} characters.`;

/** What a person types, and whether it can be sent. Without a title, for a reply. */
export function useWriting(before: Words, hasTitle: boolean) {
  const [words, setWords] = useState(before);
  // One id for the same words, so another try after a lost answer adds nothing.
  const given = useRef<{ id: string; of: string } | null>(null);
  const set = (next: Partial<Words>) => setWords((now) => ({ ...now, ...next }));
  const title = cleaned(words.title).replaceAll('\n', ' ').trim();
  const text = cleaned(words.text).trim();
  const isReady =
    CommunityText.safeParse(text).success && (!hasTitle || CommunityTitle.safeParse(title).success);
  return {
    words,
    set,
    isReady,
    errors: {
      title: title.length > MAX_COMMUNITY_TITLE ? limit(MAX_COMMUNITY_TITLE) : null,
      text: text.length > MAX_COMMUNITY_TEXT ? limit(MAX_COMMUNITY_TEXT) : null,
    },
    sent: { ...(hasTitle && { title }), text },
    clear: () => {
      given.current = null;
      setWords({ title: '', text: '' });
    },
    idOf: (): string => {
      const of = JSON.stringify([title, text]);
      if (given.current?.of !== of) {
        given.current = { id: newId(), of };
      }
      return given.current.id;
    },
  };
}
export type Writing = ReturnType<typeof useWriting>;
