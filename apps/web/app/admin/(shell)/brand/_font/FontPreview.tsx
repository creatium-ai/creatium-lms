'use client';

import { Button, Checkbox, SectionCard } from '@open-lms/maker-ui';
import { useRef, useState, type JSX } from 'react';
import type { Installed } from '../../../../_brand/font-files';
import { PartTitle } from '../_screen/LiveState';
import { ACCEPT } from './font-file';
import { STYLES, usePreviewFonts, type Fonts, type Style } from './use-preview-fonts';
import * as S from './styles';

export function Sample({ fonts, installed }: { fonts: Fonts; installed?: Installed }): JSX.Element {
  function family(style: Style) {
    const face = (fonts[style] ?? fonts.Regular)?.face ?? installed?.Regular;
    return face
      ? { fontFamily: `"${face.family}", "Inter Variable", Inter, sans-serif` }
      : undefined;
  }
  return (
    <S.Sample style={family('Regular')}>
      <span aria-hidden="true">Aa</span>
      <div>
        <strong style={family('Bold')}>Welcome back, Asha</strong>
        Your next lesson is <em style={family('Italic')}>Listening well</em>.
      </div>
    </S.Sample>
  );
}

interface FileProps {
  kind: Style;
  preview: ReturnType<typeof usePreviewFonts>;
  installed?: boolean;
}

export function Picker({ kind, preview, installed }: FileProps): JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const action = installed || preview.fonts[kind] ? 'Replace' : 'Choose';
  return (
    <>
      <input
        ref={input}
        hidden
        type="file"
        accept={ACCEPT}
        aria-label={`${kind} font`}
        disabled={!!preview.pending}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) {
            void preview.choose(kind, file);
          }
        }}
      />
      <Button
        variant="secondary"
        size="sm"
        aria-label={`${action} file for ${kind} font`}
        loading={preview.pending === kind}
        disabled={!!preview.pending}
        onClick={() => input.current?.click()}
      >
        {action === 'Replace' ? 'Replace' : 'Choose file'}
      </Button>
    </>
  );
}

function FileRow({ kind, preview }: FileProps): JSX.Element {
  const choice = preview.fonts[kind];
  return (
    <S.Row>
      <div>
        {kind}
        {kind === 'Italic' && ' (optional)'}
        {choice && <S.Help>{choice.name}</S.Help>}
      </div>
      <S.Row>
        {choice && (
          <Button
            size="sm"
            variant="tertiary"
            aria-label={`Remove ${kind} font`}
            disabled={!!preview.pending}
            onClick={() => preview.remove(kind)}
          >
            Remove
          </Button>
        )}
        <Picker kind={kind} preview={preview} />
      </S.Row>
    </S.Row>
  );
}

function CustomFiles(): JSX.Element {
  const preview = usePreviewFonts();
  return (
    <>
      <S.Files>
        {STYLES.map((kind) => (
          <FileRow key={kind} kind={kind} preview={preview} />
        ))}
      </S.Files>
      {preview.error && <div role="alert">{preview.error}</div>}
      <Sample fonts={preview.fonts} />
    </>
  );
}

function CustomFont({ back }: { back: () => void }): JSX.Element {
  const [licensed, setLicensed] = useState(false);
  return (
    <>
      <S.Intro>
        <div>Company font</div>
        <Button variant="tertiary" size="sm" onClick={back}>
          Use Inter
        </Button>
        <S.Help>WOFF2, WOFF, TTF or OTF · 2 MB per file</S.Help>
      </S.Intro>
      <Checkbox
        checked={licensed}
        onChange={setLicensed}
        label="I have a license to use these fonts."
      />
      {licensed ? <CustomFiles /> : <Sample fonts={{}} />}
    </>
  );
}

/** A local specimen only. The Brand form and its publish action never receive a file. */
export function FontPreview(): JSX.Element {
  const [custom, setCustom] = useState(false);
  return (
    <SectionCard
      title={<PartTitle>Font</PartTitle>}
      description="Preview only. Files stay on this device."
    >
      <S.Stack>
        {custom ? (
          <CustomFont back={() => setCustom(false)} />
        ) : (
          <>
            <S.Row>
              <div>
                Inter<S.Help>Included with Open LMS</S.Help>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setCustom(true)}>
                Try your own font
              </Button>
            </S.Row>
            <Sample fonts={{}} />
          </>
        )}
      </S.Stack>
    </SectionCard>
  );
}
