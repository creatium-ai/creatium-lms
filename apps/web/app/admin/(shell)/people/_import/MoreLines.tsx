'use client';

import { Button } from '@open-lms/maker-ui';
import { useEffect, useRef, useState, type JSX, type ReactNode } from 'react';
import * as C from '../_copy/import';
import * as S from './styles';

const FIRST = 10;
const STEP = 100;

export interface MoreLinesProps<Row> {
  title: string;
  about?: string;
  /** At the end of the heading. */
  action?: ReactNode;
  /** Between the heading and the lines. */
  note?: ReactNode;
  rows: readonly Row[];
  /** How many there are. The answer does not always hold them all. */
  total: number;
  keyOf: (row: Row) => string | number;
  /** The cells of one line. */
  lineOf: (row: Row) => ReactNode;
}

function Line({ focused, children }: { focused: boolean; children: ReactNode }): JSX.Element {
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (focused) {
      item.current?.focus();
    }
  }, [focused]);
  return (
    <S.Line ref={item} tabIndex={focused ? -1 : undefined}>
      {children}
    </S.Line>
  );
}

const shownBefore = (shown: number): number =>
  FIRST + Math.floor((shown - FIRST - 1) / STEP) * STEP;

/** A list of a file's lines, the first few until more are asked for. */
export function MoreLines<Row>(props: MoreLinesProps<Row>): JSX.Element {
  const { title, about, action, note, rows, total, keyOf, lineOf } = props;
  const [shown, setShown] = useState(FIRST);
  const more = Math.min(STEP, rows.length - shown);
  // After the first ones, the line that follows them takes the focus of the button.
  const next = shown > FIRST ? shownBefore(shown) : null;
  return (
    <S.Panel role="region" aria-label={title}>
      <S.HeadingRow>
        <S.Heading>
          <S.Title>{title}</S.Title>
          {about ? <S.Soft>{about}</S.Soft> : null}
        </S.Heading>
        {action}
      </S.HeadingRow>
      {note}
      {rows.length > 0 ? (
        <S.Lines aria-label={title}>
          {rows.slice(0, shown).map((row, at) => (
            <Line key={keyOf(row)} focused={at === next}>
              {lineOf(row)}
            </Line>
          ))}
        </S.Lines>
      ) : null}
      {more > 0 ? (
        <S.Buttons>
          <Button variant="secondary" onClick={() => setShown(shown + more)}>
            {C.showMore(more)}
          </Button>
        </S.Buttons>
      ) : null}
      {more <= 0 && total > rows.length ? (
        <S.Soft>{rows.length > 0 ? C.notShown(total - rows.length) : C.noneShown(total)}</S.Soft>
      ) : null}
    </S.Panel>
  );
}
