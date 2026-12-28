'use client';

import { MAX_MODULE_ITEMS, MAX_TITLE_LENGTH } from '@open-lms/contracts';
import { Button, Checkbox, Notice, Select, TextArea, TextField } from '@open-lms/maker-ui';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useRef, type JSX, type KeyboardEvent } from 'react';
import type { DirectState } from './useDirectLessons';
import { TILE } from './add-copy';
import * as S from './direct-styles';
import { WithPreview } from './add-styles';
import { TO_PRACTICE, type LinkedKind } from './choices';
import type { Entry } from './direct-lessons';
import { LessonPreview } from './LessonPreview';
import { AddIcon } from './icons';

const options = (['link', 'video', ...TO_PRACTICE] as const).map((value) => ({
  value,
  label: TILE[value].name,
}));
const linkLabel = 'Paste a link or embed code';

function Fields({
  row,
  index,
  state,
}: {
  row: Entry;
  index: number;
  state: DirectState;
}): JSX.Element {
  const { edit, review } = state;
  const line = review ? '' : ' ' + (index + 1);
  const changeType = (value: string) => {
    const kind: LinkedKind = options.find((o) => o.value === value)?.value ?? 'link';
    edit(index, { kind });
  };
  return (
    <S.Entry data-row={!review || undefined}>
      <Select
        disabled={state.library.busy}
        label={'Type' + line}
        value={row.kind}
        options={options}
        onChange={changeType}
      />
      <TextField
        disabled={state.library.busy}
        label={'Name' + line}
        placeholder="What learners see"
        maxLength={MAX_TITLE_LENGTH}
        value={row.title}
        onChange={(event) => edit(index, { title: event.target.value })}
        error={row.issue ? 'Link ' + (row.line ?? index + 1) + ': ' + row.issue : undefined}
      />
    </S.Entry>
  );
}

function submitLine(event: KeyboardEvent<HTMLTextAreaElement>, state: DirectState): void {
  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
    event.preventDefault();
    void state.add();
  }
}

function pasteError({ overflow, rows }: DirectState): string | undefined {
  if (overflow) {
    return 'Paste up to ' + MAX_MODULE_ITEMS + ' links at once.';
  }
  const [row] = rows;
  return rows.length === 1 && row?.issue ? 'Link ' + (row.line ?? 1) + ': ' + row.issue : undefined;
}

function Paste({ state }: { state: DirectState }): JSX.Element {
  const { text, rows, type, advance, disabled } = state;
  const small = useMediaQuery('(max-width: 560px)');
  const field = useRef<HTMLTextAreaElement>(null);
  const empty = !text.trim();
  const next = () => (empty ? field.current?.focus() : advance());
  return (
    <S.Paste data-paste>
      <S.LinkBox>
        <AddIcon name="link" />
        <TextArea
          ref={field}
          label={linkLabel}
          resize="none"
          placeholder={small ? 'https://' : 'https://  One per line for several lessons'}
          rows={Math.min(4, Math.max(1, rows.length))}
          value={text}
          onChange={(event) => type(event.target.value)}
          error={pasteError(state)}
          onKeyDown={(event) => submitLine(event, state)}
        />
      </S.LinkBox>
      <Button type="button" onClick={next} disabled={!empty && disabled}>
        Add
      </Button>
    </S.Paste>
  );
}

function Review({ state }: { state: DirectState }): JSX.Element {
  const { text, rows, type, library } = state;
  const row = rows[0] ?? { raw: '', title: '', kind: 'link' as const };
  return (
    <WithPreview>
      <S.Entry>
        <TextField
          disabled={library.busy}
          label="Link"
          value={text}
          onChange={(event) => type(event.target.value)}
        />
        <Fields row={row} index={0} state={state} />
        <Checkbox
          label="Also save to library"
          checked={library.keep}
          disabled={library.busy}
          onChange={library.change}
        />
        {library.issue ? (
          <Notice tone="warning" role="alert">
            {library.issue}
          </Notice>
        ) : null}
      </S.Entry>
      <LessonPreview kind={row.kind} title={row.title} />
    </WithPreview>
  );
}
export function DirectLessons({ state }: { state: DirectState }): JSX.Element {
  const { rows, review } = state;
  if (review) {
    return <Review state={state} />;
  }
  return (
    <>
      <Paste state={state} />
      {rows.length > 1
        ? rows.map((row, index) => (
            <Fields key={index + '-' + row.raw} row={row} index={index} state={state} />
          ))
        : null}
    </>
  );
}
