'use client';

import { Button, Checkbox } from '@open-lms/maker-ui';
import { versionOf } from '../../../../_brand/font-files';
import { useId, useState } from 'react';
import { FieldRow } from '../_screen/FieldRow';
import { NotLiveYet } from '../_screen/LiveState';
import { FontPreview, Picker, Sample } from './FontPreview';
import type { FontDraft } from './use-font-draft';
import { STYLES, type Style } from './use-preview-fonts';
import * as S from './styles';

type Scope = NonNullable<FontDraft['scope']>;
interface RowProps {
  draft: FontDraft;
  kind: Style;
  busy: boolean;
}

function requireRegular(scope: FontDraft['scope'], kind: Style) {
  return kind === 'Regular' && !!(scope?.fonts.Bold || scope?.fonts.Italic);
}

function FileActions({ draft, kind, busy }: RowProps) {
  const { scope, preview, removal, style } = draft;
  if (busy || removal || (style && style !== kind)) {
    return null;
  }
  const installed = scope?.fonts[kind];
  const canRemove = preview.fonts[kind] || (versionOf(installed) && !requireRegular(scope, kind));
  return (
    <S.Row>
      <Picker kind={kind} preview={preview} installed={!!installed} />
      {canRemove && (
        <Button
          size="sm"
          variant="tertiary"
          disabled={!!preview.pending}
          aria-label={`Remove ${kind} font`}
          onClick={() => draft.remove(kind)}
        >
          Remove
        </Button>
      )}
    </S.Row>
  );
}

function FileRow(props: RowProps) {
  const { draft, kind } = props;
  const file = draft.preview.fonts[kind];
  const applied = draft.scope?.fonts[kind] ? 'In use' : 'No file selected';
  return (
    <S.Row>
      <div>
        {kind}
        <S.FileName>{file?.name ?? draft.name(kind) ?? applied}</S.FileName>
        {draft.removal?.style === kind && <S.Help>Will be removed when published.</S.Help>}
        {requireRegular(draft.scope, kind) && !file && (
          <S.Help>Remove Bold and Italic before Regular.</S.Help>
        )}
      </div>
      <FileActions {...props} />
    </S.Row>
  );
}

function Current({ scope }: { scope: Scope }) {
  return (
    <>
      {scope.busy && <S.Help role="status">Loading font…</S.Help>}
      {scope.failed && (
        <div role="alert">
          Some fonts could not load.{' '}
          <Button variant="tertiary" size="sm" onClick={scope.reload}>
            Try again
          </Button>
        </div>
      )}
      <S.Help>
        WOFF2, WOFF, TTF or OTF · 2 MB per file. Anyone who can view the pages can retrieve the
        font.
      </S.Help>
    </>
  );
}

interface Props {
  draft?: FontDraft;
  busy?: boolean;
  preview?: boolean;
}

export function CompanyFontCard({ draft, busy, preview }: Props) {
  const scope = draft?.scope;
  const [open, setOpen] = useState(false);
  if (!draft || !scope) {
    return preview ? (
      <FontPreview />
    ) : (
      <>
        <FieldRow title="Font" aria-expanded={open} onClick={() => setOpen(!open)}>
          Inter
        </FieldRow>
        {open && <Sample fonts={{}} />}
      </>
    );
  }
  return <CompanyEditor draft={draft} scope={scope} pending={!!busy || scope.busy} />;
}
type EditorProps = { draft: FontDraft; scope: Scope; pending: boolean };
function CompanyEditor({ draft, scope, pending }: EditorProps) {
  const state = useId();
  const [open, setOpen] = useState(false);
  const own =
    draft.preview.fonts.Regular || (scope.fonts.Regular && draft.removal?.style !== 'Regular');
  return (
    <>
      <FieldRow
        title="Font"
        aria-label={open ? 'Done editing font' : 'Change font'}
        aria-describedby={draft.part ? state : undefined}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {own ? 'Company font' : 'Inter'}
        <NotLiveYet id={state} unless={!draft.part} />
      </FieldRow>
      {(open || scope.failed) && (
        <S.Stack>
          <Current scope={scope} />
          {open && <Editing draft={draft} pending={pending} scope={scope} />}
        </S.Stack>
      )}
    </>
  );
}

function Editing({ draft, pending, scope }: EditorProps) {
  const { licensed, setLicensed, preview: sample } = draft;
  const own = !!scope.fonts.Regular;
  return (
    <>
      <Checkbox
        checked={licensed}
        disabled={pending || !!sample.pending}
        onChange={setLicensed}
        label="I have a license to use these fonts on the web."
      />
      {licensed && (
        <S.Files>
          {STYLES.filter((kind) => kind === 'Regular' || own).map((kind) => (
            <FileRow draft={draft} busy={pending} key={kind} kind={kind} />
          ))}
        </S.Files>
      )}
      {sample.error && <div role="alert">{sample.error}</div>}
      <Sample
        fonts={sample.fonts}
        installed={draft.removal?.style === 'Regular' ? undefined : scope.fonts}
      />
    </>
  );
}
