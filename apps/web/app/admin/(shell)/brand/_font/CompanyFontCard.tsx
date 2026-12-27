'use client';

import { Button, Checkbox, SectionCard } from '@open-lms/maker-ui';
import { versionOf } from '../../../../_brand/font-files';
import { PartTitle } from '../_screen/LiveState';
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
        <S.Help>{file?.name ?? draft.name(kind) ?? applied}</S.Help>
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
  const own = !!scope.fonts.Regular;
  return (
    <>
      <S.Row>
        <div>
          {own ? 'Company font' : 'Inter'}
          <S.Help>{own ? 'Inter fills in missing characters.' : 'Included with Open LMS'}</S.Help>
        </div>
        {scope.busy && <S.Help role="status">Loading font…</S.Help>}
      </S.Row>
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
  if (!draft || !scope) {
    return preview ? <FontPreview /> : null;
  }
  const pending = !!busy || scope.busy;
  return (
    <SectionCard
      title={<PartTitle isLive={!draft.part}>Font</PartTitle>}
      description="Your font appears on signed-in pages. Sign-in and email keep Inter."
    >
      <S.Stack>
        <Current scope={scope} />
        <Editing draft={draft} pending={pending} scope={scope} />
      </S.Stack>
    </SectionCard>
  );
}

function Editing({ draft, pending, scope }: { draft: FontDraft; pending: boolean; scope: Scope }) {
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
