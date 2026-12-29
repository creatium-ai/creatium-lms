'use client';

import { useRef, useState } from 'react';
import { addItemAction } from '../../_library/actions';
import { EMPTY_ITEM, checkItem } from '../../_library/item-form';
import { linkValuesOf } from '../../_form/link-shown';
import type { Draft, DraftItem } from '../draft';
import { checkedEntries, readEntries, type Entry } from './direct-lessons';

interface Props {
  draft: Draft;
  room: number;
  save: (item: DraftItem) => void;
  report: (titles: readonly string[]) => void;
}

const failed =
  'Could not save to the library. Check the library or turn off the extra copy and add to this course only.';

/** Only a reviewed, explicitly opted-in link can make an independent library item. */
async function copyToLibrary({ title, content }: DraftItem): Promise<string | null> {
  if (content.kind !== 'link') {
    return 'Add a video with its length in the library first.';
  }
  const values = { ...EMPTY_ITEM, ...linkValuesOf(content), title, url: content.url };
  const validation = checkItem(values);
  if (!validation.ok) {
    return Object.values(validation.errors)[0] ?? failed;
  }
  try {
    const answer = await addItemAction(values);
    return answer.kind === 'added' ? null : failed;
  } catch {
    return failed;
  }
}

function useCopy() {
  const [keep, setKeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const inFlight = useRef(false);
  const change = (value: boolean) => {
    setIssue(null);
    setKeep(value);
  };
  const copy = async (item: DraftItem) => {
    if (inFlight.current) {
      return false;
    }
    inFlight.current = true;
    setBusy(true);
    const message = await copyToLibrary(item);
    inFlight.current = false;
    setBusy(false);
    setIssue(message);
    return message === null;
  };
  return { keep, busy, issue, copy, change };
}

function useEntryFields() {
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Entry[]>([]);
  const [review, setReview] = useState(false);
  const overflow = !!text.trim() && !rows.length;
  const type = (value: string) => {
    setText(value);
    setRows((current) => readEntries(value, current));
  };
  const edit = (index: number, change: Partial<Entry>) =>
    setRows((current) =>
      current.map((row, i) => (i === index ? { ...row, ...change, issue: undefined } : row)),
    );
  return { text, rows, overflow, type, edit, review, setReview, setText, setRows };
}

export function useDirectLessons({ draft, room, save, report }: Props) {
  const fields = useEntryFields();
  const { overflow, rows, review, setReview, setText, setRows } = fields;
  const submitted = useRef<readonly Entry[] | null>(null);
  const library = useCopy();
  const disabled = overflow || !rows.length || !room || library.busy;
  const back = () => {
    if (!library.busy) {
      library.change(false);
      setReview(false);
    }
  };
  const add = async () => {
    if (disabled || submitted.current === rows) {
      return;
    }
    const { accepted, remaining } = checkedEntries(rows, draft, room);
    const [one] = accepted;
    if (one) {
      submitted.current = rows;
    }
    if (review && library.keep && one && !(await library.copy(one))) {
      submitted.current = null;
      return;
    }
    if (accepted.length) {
      accepted.forEach(save);
      report(accepted.map((item) => item.title));
    }
    back();
    setRows(remaining);
    setText(remaining.map((row) => row.raw).join('\n'));
  };
  const advance = () => (rows.length === 1 ? setReview(true) : void add());
  return { ...fields, library, add, back, advance, disabled };
}
export type DirectState = ReturnType<typeof useDirectLessons>;
