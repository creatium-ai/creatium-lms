'use client';

import type { CourseGlossary, GlossaryTerm } from '@open-lms/contracts';
import { Button, SearchField } from '@open-lms/maker-ui';
import { useState } from 'react';
import * as S from '../_announcements/styles';
import { EditButton } from '../_outline/details-styles';
import { GLOSSARY_COPY as C, moreWaitingText } from './copy';

/** What is open over the card. `item` is null while a new term is written. */
export interface Opened {
  kind: 'write' | 'review' | 'delete';
  item: GlossaryTerm | null;
}
type Open = (to: Opened) => void;

/** With more than these, the rest comes on asking, and a search stands over them. */
const SHOWN = 8;

const WORDS = { write: C.edit, review: C.review, delete: C.remove } as const;

function Row({ item, ways, open }: { item: GlossaryTerm; ways: Opened['kind'][]; open: Open }) {
  return (
    <li>
      <h3>{item.term}</h3>
      <p>{item.meaning}</p>
      <S.Facts>
        <S.RowWays>
          {ways.map((kind) => (
            <EditButton
              key={kind}
              type="button"
              aria-label={`${WORDS[kind]} ${item.term}`}
              onClick={() => open({ kind, item })}
            >
              {WORDS[kind]}
            </EditButton>
          ))}
        </S.RowWays>
      </S.Facts>
    </li>
  );
}

/** What people suggested, the oldest first. Nobody is named. */
export function Waiting(props: Pick<CourseGlossary, 'waiting' | 'waitingCount'> & { open: Open }) {
  const { waiting, waitingCount, open } = props;
  const more = waitingCount - waiting.length;
  return waiting.length === 0 ? null : (
    <section>
      <S.Note>
        {C.waiting} ({waitingCount})
      </S.Note>
      <S.List aria-label={C.waiting}>
        {waiting.map((item) => (
          <Row key={item.id} item={item} ways={['review']} open={open} />
        ))}
      </S.List>
      {more > 0 ? <S.Note>{moreWaitingText(more)}</S.Note> : null}
    </section>
  );
}

/** What people read, in the order of the alphabet. */
export function Terms({ terms, open }: { terms: readonly GlossaryTerm[]; open: Open }) {
  const [search, setSearch] = useState('');
  const [all, setAll] = useState(false);
  const wanted = search.trim().toLowerCase();
  const found = terms.filter(({ term, meaning }) =>
    `${term}\n${meaning}`.toLowerCase().includes(wanted),
  );
  const shown = all || wanted !== '' ? found : found.slice(0, SHOWN);
  return (
    <>
      {terms.length > SHOWN ? (
        <SearchField
          aria-label={C.search}
          placeholder={C.search}
          value={search}
          onChange={setSearch}
        />
      ) : null}
      <S.List aria-label={C.terms}>
        {shown.map((item) => (
          <Row key={item.id} item={item} ways={['write', 'delete']} open={open} />
        ))}
      </S.List>
      {terms.length > 0 && found.length === 0 ? <S.Note role="status">{C.noMatch}</S.Note> : null}
      {shown.length < found.length ? (
        <Button variant="secondary" onClick={() => setAll(true)}>
          {C.all}
        </Button>
      ) : null}
    </>
  );
}
