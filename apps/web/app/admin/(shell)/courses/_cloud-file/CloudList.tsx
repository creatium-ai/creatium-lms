'use client';

import type { CloudFileEntry } from '@open-lms/contracts';
import { Button, Notice, Spinner } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { readableSize } from '../_upload/amounts';
import { Soft } from '../_upload/styles';
import { CLOUD_COPY } from './cloud-copy';
import * as S from './cloud-styles';
import { OpenTitle } from './OpenTitle';
import { useCloudList } from './useCloudList';

const C = CLOUD_COPY.list;

const aboutOf = ({ kind, byteSize, fits }: CloudFileEntry): string => {
  if (kind === 'folder') {
    return C.folder;
  }
  return fits ? readableSize(byteSize ?? 0) : C.tooLarge;
};

interface EntriesProps {
  label: string;
  items: CloudFileEntry[];
  onChoose: (one: CloudFileEntry) => void;
}

const Entries = ({ label, items, onChoose }: EntriesProps): JSX.Element => (
  <S.Entries aria-label={label}>
    {items.map((one) => (
      <li key={one.id}>
        <S.Entry type="button" disabled={!one.fits} onClick={() => onChoose(one)}>
          <span>{one.name}</span> <span>{aboutOf(one)}</span>
        </S.Entry>
      </li>
    ))}
  </S.Entries>
);

type FolderState = ReturnType<typeof useCloudList>;

/** What is said under the files: that there are none, more to come, or what went wrong. */
function Rest({ items, next, isLoading, problem, more }: FolderState): JSX.Element | null {
  if (isLoading) {
    return <Spinner label={C.loading} />;
  }
  if (problem === null && next === null) {
    return items.length === 0 ? <Soft>{C.empty}</Soft> : null;
  }
  return (
    <>
      {problem ? <Notice tone="warning">{problem}</Notice> : null}
      <div>
        <Button size="sm" variant="secondary" onClick={more}>
          {problem ? C.retry : C.more}
        </Button>
      </div>
    </>
  );
}

interface CloudListProps {
  /** Whose drive it is, as people call it. */
  from: string;
  ticket: string;
  onPick: (file: CloudFileEntry) => void;
  onCancel: () => void;
}

/** The author's own drive, with only its folders and the files that can be a lesson. */
export function CloudList({ from, ticket, onPick, onCancel }: CloudListProps): JSX.Element {
  const list = useCloudList(ticket);
  const { folder, items, enter, back } = list;
  const label = folder ?? from;
  return (
    <S.Open>
      <S.Head>
        {folder === null ? null : (
          <Button size="sm" variant="secondary" onClick={back}>
            {C.back}
          </Button>
        )}
        <OpenTitle text={label} />
        <Button size="sm" variant="tertiary" onClick={onCancel}>
          {CLOUD_COPY.cancel}
        </Button>
      </S.Head>
      {items.length > 0 ? (
        <Entries
          label={label}
          items={items}
          onChoose={(one) => (one.kind === 'folder' ? enter(one) : onPick(one))}
        />
      ) : null}
      <Rest {...list} />
    </S.Open>
  );
}
