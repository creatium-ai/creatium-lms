'use client';

import { Button, Checkbox, SectionCard } from '@open-lms/maker-ui';
import { versionOf } from '../../../../_brand/font-files';
import { PartTitle } from '../_screen/LiveState';
import { FontPreview, Picker, Sample } from './FontPreview';
import type { FontDraft } from './use-font-draft';
import { STYLES, type Style } from './use-preview-fonts';
import * as S from './styles';

function FileRow({ draft, kind, busy }: { draft: FontDraft; kind: Style; busy: boolean }) {
  const { scope, preview, removal, style } = draft;
  const file = preview.fonts[kind];
  const installed = scope?.fonts[kind];
  const removing = removal?.style === kind;
  const canChange = !busy && !removal && (!style || style === kind);
  const dependents = kind === 'Regular' && (scope?.fonts.Bold || scope?.fonts.Italic);
  const canRemove = file || (versionOf(installed) && !dependents);
  return (
    <S.Row>
      <div>
        {kind}
        <S.Help>
          {file?.name ?? draft.name(kind) ?? (installed ? 'In use' : 'No file selected')}
        </S.Help>
        {removing && <S.Help>Will be removed when published.</S.Help>}
        {dependents && !file && <S.Help>Remove Bold and Italic before Regular.</S.Help>}
      </div>
      {canChange && (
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
      )}
    </S.Row>
  );
}

export function CompanyFontCard({
  draft,
  busy,
  preview,
}: {
  draft?: FontDraft;
  busy?: boolean;
  preview?: boolean;
}) {
  const scope = draft?.scope;
  if (!draft || !scope) return preview ? <FontPreview /> : null;
  const own = !!scope.fonts.Regular;
  const pending = busy || scope.busy;
  const { licensed, setLicensed, preview: sample } = draft;
  return (
    <SectionCard
      title={<PartTitle isLive={!draft.part}>Font</PartTitle>}
      description="Your font appears on signed-in pages. Sign-in and email keep Inter."
    >
      <S.Stack>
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
      </S.Stack>
    </SectionCard>
  );
}
