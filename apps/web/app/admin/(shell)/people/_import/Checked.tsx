'use client';

import { companyLimitMessage, type ImportCheckResponse, type ImportRow } from '@open-lms/contracts';
import { Button, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import * as C from '../_copy/import';
import * as Change from '../_copy/import-change';
import { hasMarks, leftOutRows, saveCsv } from './csv-file';
import { LineList, type LineListProps } from './LineList';
import * as S from './styles';

export const toSave = ({ counts }: ImportCheckResponse): number => counts.new + counts.changed;

export function GetLeftOut(props: { check: ImportCheckResponse; label: string }): JSX.Element {
  const { check, label } = props;
  return (
    <Button variant="secondary" onClick={() => saveCsv(C.LEFT_OUT_FILE, leftOutRows(check))}>
      {label}
    </Button>
  );
}

export const AboutMarks = ({ check }: { check: ImportCheckResponse }): JSX.Element | null =>
  hasMarks(check) ? <S.Soft>{C.MARKED}</S.Soft> : null;

export function PeopleLimit({
  peopleLimit,
  overLimit,
}: Pick<ImportCheckResponse, 'peopleLimit' | 'overLimit'>) {
  return peopleLimit && overLimit ? (
    <Notice tone="warning">{companyLimitMessage('people', peopleLimit, overLimit)}</Notice>
  ) : null;
}

/** What to look at before going on, when there is something. An older API names no own fields. */
function Warnings({ check }: { check: ImportCheckResponse }): JSX.Element {
  const { encoding, ownColumns = [], ignoredColumns } = check;
  return (
    <>
      <PeopleLimit {...check} />
      {encoding === 'windows-1252' ? <Notice tone="warning">{C.GUESSED_LETTERS}</Notice> : null}
      {ownColumns.length > 0 ? (
        <Notice tone="neutral">{C.ownColumnsCopy(ownColumns)}</Notice>
      ) : null}
      {ignoredColumns.length > 0 ? (
        <Notice tone="neutral">{C.ignoredCopy(ignoredColumns)}</Notice>
      ) : null}
    </>
  );
}

function ChangeList(props: Pick<LineListProps, 'rows' | 'total' | 'ownColumns'>): JSX.Element {
  const { rows, total, ownColumns } = props;
  const changes = rows.flatMap((row) => row.changes ?? []);
  const givesRole = changes.some(({ what }) => what === 'role');
  const moves = changes.some(({ what, from }) => what === 'team' && from.length > 0);
  return (
    <LineList
      title={Change.CHANGED_TITLE}
      about={Change.CHANGED_ABOUT}
      note={
        <>
          {moves ? <S.Soft>{Change.COURSES_END}</S.Soft> : null}
          {givesRole ? <S.Soft>{Change.INVITES_END}</S.Soft> : null}
        </>
      }
      rows={rows}
      total={total}
      ownColumns={ownColumns}
    />
  );
}

function Lists({ check }: { check: ImportCheckResponse }): JSX.Element {
  const { counts, rows } = check;
  const { existingTitle, existingAbout } = Change.wordsFor(check);
  const of = (outcome: ImportRow['outcome']) => rows.filter((row) => row.outcome === outcome);
  return (
    <>
      {counts.refused > 0 ? (
        <LineList
          title={C.REFUSED_TITLE}
          about={check.overLimit ? C.REFUSED_FOR_LIMIT : C.REFUSED_ABOUT}
          action={<GetLeftOut check={check} label={C.GET_REFUSED} />}
          note={<AboutMarks check={check} />}
          rows={of('refused')}
          total={counts.refused}
        />
      ) : null}
      {counts.changed > 0 ? (
        <ChangeList rows={of('changed')} total={counts.changed} ownColumns={check.ownColumns} />
      ) : null}
      {counts.new > 0 ? <LineList title={C.NEW_TITLE} rows={of('new')} total={counts.new} /> : null}
      {counts.existing > 0 ? (
        <LineList
          title={existingTitle}
          about={existingAbout}
          rows={of('existing')}
          total={counts.existing}
        />
      ) : null}
    </>
  );
}

export interface CheckedProps {
  file: string;
  check: ImportCheckResponse;
  onImport: () => void;
  onAnother: () => void;
}

function mailNote(check: ImportCheckResponse): string {
  const { counts } = check;
  if (counts.new > 0) {
    return C.NO_INVITES_SENT;
  }
  return counts.changed > 0 ? Change.NO_INVITES : Change.wordsFor(check).nothing;
}

/** What an import of the file will do, before it does it. */
export function Checked({ file, check, onImport, onAnother }: CheckedProps): JSX.Element {
  const { counts } = check;
  const words = Change.wordsFor(check);
  const useful = toSave(check) > 0;
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <>
      <S.Panel>
        <S.Title ref={title} tabIndex={-1}>
          {file}
        </S.Title>
        <S.Counts aria-label={C.COUNTS_LABEL}>
          {words.counts.map((what) => (
            <li key={what}>
              <S.Count>{counts[what].toLocaleString('en-US')}</S.Count>{' '}
              <S.Soft as="span">{words.countCopy[what]}</S.Soft>
            </li>
          ))}
        </S.Counts>
        <Warnings check={check} />
        <Notice tone="info">{mailNote(check)}</Notice>
        <S.Buttons>
          {useful ? <Button onClick={onImport}>{C.importLabel(counts)}</Button> : null}
          <Button variant={useful ? 'tertiary' : 'primary'} onClick={onAnother}>
            {C.CHOOSE_ANOTHER}
          </Button>
        </S.Buttons>
      </S.Panel>
      <Lists check={check} />
    </>
  );
}
