'use client';

import type { ShownChange } from '@open-lms/contracts';
import type { JSX } from 'react';
import { PageBody } from '../../../../_page/PageBody';
import { pictureAt } from '../_write/pages-client';
import { factRows, type FactRow, type FactValue } from './facts';
import { WAITING_COPY as C } from './waiting-copy';
import * as S from './waiting-styles';

function Value({ value }: { value: FactValue }): JSX.Element {
  if (value === null) {
    return <S.Nothing>{C.nothing}</S.Nothing>;
  }
  if (value.kind === 'list') {
    return (
      <ul>
        {value.lines.map((line, at) => (
          <li key={at}>{line}</li>
        ))}
      </ul>
    );
  }
  return value.kind === 'page' ? (
    <PageBody doc={value.doc} pictureAt={pictureAt} />
  ) : (
    <p>{value.text}</p>
  );
}

interface SideProps {
  name: string;
  value: FactValue;
  isNew?: true;
}

const Side = ({ name, value, isNew }: SideProps): JSX.Element => (
  <S.Side data-new={isNew}>
    <dt>{name}</dt>
    <dd>
      <Value value={value} />
    </dd>
  </S.Side>
);

/** One thing the change is about: old and new beside each other, one below the other on a phone. */
function Fact({ row, isAdded }: { row: FactRow; isAdded: boolean }): JSX.Element {
  return (
    <S.Fact>
      <h3>{row.label}</h3>
      <S.Sides data-one={isAdded || undefined}>
        {isAdded ? null : <Side name={C.before} value={row.before} />}
        <Side name={C.after} value={row.after} isNew />
      </S.Sides>
    </S.Fact>
  );
}

/** Everything a change is about. Something new has no old side. */
export function Comparison({ shown }: { shown: ShownChange }): JSX.Element {
  const isAdded = shown.before === null;
  return (
    <>
      {isAdded ? <p>{C.added}</p> : null}
      {factRows(shown).map((row) => (
        <Fact key={row.fact} row={row} isAdded={isAdded} />
      ))}
    </>
  );
}
