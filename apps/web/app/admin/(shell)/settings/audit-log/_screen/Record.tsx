'use client';

import type { JSX } from 'react';
import { Named, Pictured, PlaceLink, Sentence } from '../../../../_ui/ActivityParts';
import type { AuditRow } from '../_copy/sentence';
import * as S from './styles';
import { ClockTime } from './When';

const Note = ({ text }: { text: string | null }): JSX.Element | null =>
  text ? <S.Quiet> ({text})</S.Quiet> : null;

/** Who made the change, whose name opens their page if they have one. */
const Who = ({ row }: { row: AuditRow }): JSX.Element =>
  row.whoHref === null ? (
    <Named name={row.who} madeAt={row.whoMadeAt} />
  ) : (
    <S.WhoLink href={row.whoHref}>{row.who}</S.WhoLink>
  );

/** What the change was made to. */
const About = ({ row }: { row: AuditRow }): JSX.Element =>
  row.href === null ? (
    <Named name={row.to} madeAt={row.toMadeAt} />
  ) : (
    <PlaceLink href={row.href}>{row.to}</PlaceLink>
  );

function Where({ place }: Pick<AuditRow, 'place'>): JSX.Element | null {
  if (place === null) {
    return null;
  }
  return (
    <> {place.href === null ? place.name : <PlaceLink href={place.href}>{place.name}</PlaceLink>}</>
  );
}

/** One record: a sentence, what it leaves out in quiet words, and the time. */
export const Record = ({ row }: { row: AuditRow }): JSX.Element => (
  <S.Record>
    <Pictured {...row} />
    <S.Said>
      <Sentence>
        <Who row={row} />
        <Note text={row.whoNote} /> {row.did} <About row={row} />
        <Note text={row.toNote} />
        {row.after ? ` ${row.after}` : null}
        <Where place={row.place} />
        {row.facts.map((fact) => (
          <S.Quiet key={fact}> · {fact}</S.Quiet>
        ))}
      </Sentence>
      <S.Time>
        <ClockTime at={row.at} />
      </S.Time>
    </S.Said>
  </S.Record>
);
