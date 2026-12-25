'use client';

import { IMPORT_LIMITS } from '@open-lms/contracts';
import { Button, Checkbox, FileDrop, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import * as C from '../_copy/import';
import { saveCsv } from './csv-file';
import * as S from './styles';
import type { ImportProblem } from './useImport';

const ACCEPT = '.csv,text/csv';

/** Why the last file was not used. Focus comes here, since what had it is gone. */
function Problem(props: { problem: ImportProblem; onAgain: () => void }): JSX.Element {
  const { problem, onAgain } = props;
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <S.Panel role="alert">
      <S.Heading>
        <S.Title ref={title} tabIndex={-1}>
          {problem.title}
        </S.Title>
      </S.Heading>
      <Notice tone="warning">{problem.text}</Notice>
      {problem.again ? (
        <S.Buttons>
          <Button onClick={onAgain}>{C.CHECK_AGAIN}</Button>
        </S.Buttons>
      ) : null}
    </S.Panel>
  );
}

const FileNeeds = (): JSX.Element => (
  <S.Panel role="region" aria-label={C.COLUMNS_TITLE}>
    <S.HeadingRow>
      <S.Heading>
        <S.Title>{C.COLUMNS_TITLE}</S.Title>
        <S.Soft>{C.COLUMNS_ABOUT}</S.Soft>
      </S.Heading>
      <Button variant="secondary" onClick={() => saveCsv(C.EXAMPLE_FILE, C.EXAMPLE_ROWS)}>
        {C.GET_EXAMPLE}
      </Button>
    </S.HeadingRow>
    <S.Columns>
      {C.COLUMNS.map(({ name, about }) => (
        <Column key={name} name={name} about={about} />
      ))}
    </S.Columns>
  </S.Panel>
);

export interface ChoosingProps {
  problem: ImportProblem | null;
  /** Whether people who are here already are updated too. */
  update: boolean;
  onUpdate: (update: boolean) => void;
  onChoose: (file: File) => void;
  onAgain: () => void;
}

/** Where a file goes, and what has to be in it. */
export function Choosing(props: ChoosingProps): JSX.Element {
  const { problem, update, onUpdate, onChoose, onAgain } = props;
  return (
    <>
      {problem ? <Problem problem={problem} onAgain={onAgain} /> : null}
      <S.Panel>
        <Checkbox
          label={C.UPDATE_LABEL}
          description={C.UPDATE_ABOUT}
          checked={update}
          onChange={onUpdate}
        />
        <FileDrop
          label={C.FILE_LABEL}
          hint={C.FILE_HINT}
          dropText={C.DROP_HERE}
          buttonLabel={C.CHOOSE_FILE}
          accept={ACCEPT}
          maxBytes={IMPORT_LIMITS.bytes}
          messages={{ type: () => C.NOT_CSV, size: () => C.TOO_BIG }}
          value={null}
          onChange={(file) => (file ? onChoose(file) : undefined)}
        />
      </S.Panel>
      <FileNeeds />
    </>
  );
}

const Column = ({ name, about }: { name: string; about: string }): JSX.Element => (
  <>
    <dt>{name}</dt>
    <dd>{about}</dd>
  </>
);
