'use client';

import { Button, Checkbox, SectionCard } from '@open-lms/maker-ui';
import { useState } from 'react';
import { useCompanyFonts } from '../../../../_brand/CompanyFonts';
import { FONT_SLOTS, LICENSE_HEADER } from '../../../../_brand/private-fonts';
import { pageLms } from '../../../../_lms/page-lms';
import { PartTitle } from '../_screen/LiveState';
import { FontPreview, Picker, Sample } from './FontPreview';
import { STYLES, usePreviewFonts, type Style } from './use-preview-fonts';
import * as S from './styles';

type Company = NonNullable<ReturnType<typeof useCompanyFonts>>;
type Preview = ReturnType<typeof usePreviewFonts>;

async function publish(company: string, kind: Style, file: File) {
  if (pageLms() !== company) {
    return 'The open LMS changed. Reload this page before saving.';
  }
  const result = await fetch('/admin-api/brand/fonts/' + FONT_SLOTS[kind], {
    method: 'PUT',
    credentials: 'same-origin',
    redirect: 'error',
    headers: { 'content-type': 'application/octet-stream', [LICENSE_HEADER]: 'true' },
    body: file,
  });
  if (result.status === 409) {
    return 'The font could not be saved. Check your company storage and try again.';
  }
  if (result.status === 400 || result.status === 413) {
    return 'Choose a valid WOFF2, WOFF, TTF or OTF font up to 2 MB.';
  }
  return result.ok ? null : 'Could not save this font. Reload and try again.';
}

function useSaving(scope: Company, preview: Preview) {
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [saved, setSaved] = useState<Style>();
  const chosen = STYLES.find((kind) => !!preview.fonts[kind]);
  async function save() {
    const file = chosen && preview.fonts[chosen]?.file;
    if (!chosen || !file || saving) {
      return;
    }
    setProblem(undefined);
    setSaving(true);
    try {
      const message = await publish(scope.company, chosen, file);
      if (message) {
        setProblem(message);
        return;
      }
      preview.remove(chosen);
      setSaved(chosen);
      scope.reload();
    } catch {
      setProblem('Check your connection and try saving again.');
    } finally {
      setSaving(false);
    }
  }
  const cancel = () => {
    setProblem(undefined);
    setSaved(undefined);
    if (chosen) {
      preview.remove(chosen);
    }
  };
  return { save, saving, chosen, cancel, problem, saved };
}

interface Rows {
  scope: Company;
  preview: Preview;
  change: ReturnType<typeof useSaving>;
}

function Styles({ scope, preview, change }: Rows) {
  const available = scope.fonts.Regular ? STYLES : STYLES.slice(0, 1);
  return (
    <S.Files>
      {available.map((kind) => (
        <S.Row key={kind}>
          <div>
            {kind}
            <S.Help>
              {preview.fonts[kind]?.name ?? (scope.fonts[kind] ? 'In use' : 'No file selected')}
            </S.Help>
          </div>
          {!change.chosen && !scope.busy && (
            <Picker kind={kind} preview={preview} installed={!!scope.fonts[kind]} />
          )}
        </S.Row>
      ))}
    </S.Files>
  );
}

function Editing({ scope }: { scope: Company }) {
  const preview = usePreviewFonts();
  const change = useSaving(scope, preview);
  const { saved } = change;
  const confirmed = saved && !change.chosen && !scope.busy && !scope.failed && scope.fonts[saved];
  return (
    <>
      <Styles scope={scope} preview={preview} change={change} />
      <Sample fonts={preview.fonts} />
      {preview.error && <div role="alert">{preview.error}</div>}
      {change.problem && <div role="alert">{change.problem}</div>}
      {change.chosen && (
        <S.Row>
          <S.Help>Preview only until you save.</S.Help>
          <S.Row>
            <Button variant="tertiary" onClick={change.cancel} disabled={change.saving}>
              Cancel
            </Button>
            <Button
              onClick={() => void change.save()}
              loading={change.saving}
              disabled={scope.busy}
            >
              Save font
            </Button>
          </S.Row>
        </S.Row>
      )}
      {confirmed && <div role="status">{saved} font saved.</div>}
    </>
  );
}

function PrivateCard({ scope }: { scope: Company }) {
  const [licensed, setLicensed] = useState(false);
  const own = !!scope.fonts.Regular;
  return (
    <SectionCard
      title={<PartTitle>Font</PartTitle>}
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
          onChange={setLicensed}
          label="I have a license to use these fonts on the web."
        />
        {licensed ? <Editing scope={scope} /> : <Sample fonts={{}} />}
      </S.Stack>
    </SectionCard>
  );
}

export function CompanyFontCard({ preview }: { preview?: boolean }) {
  const scope = useCompanyFonts();
  if (scope) {
    return <PrivateCard scope={scope} />;
  }
  return preview ? <FontPreview /> : null;
}
