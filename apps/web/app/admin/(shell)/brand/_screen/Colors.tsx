'use client';

import { useId, useRef, useState } from 'react';
import type { BrandLook } from '@open-lms/contracts';
import { drawnLook, sameLook } from '../../../../_brand/palette';
import type { BrandDraft } from './use-brand';
import type { Website } from './use-website';
import { FieldRow } from './FieldRow';
import { NotLiveYet } from './LiveState';
import { palettesFor, type ColorEdits } from './palettes';
import { PickColors } from './PickColors';
import * as S from './color-styles';

type Field = keyof BrandLook;
interface Props {
  brand: BrandDraft;
  site: Website;
  look: BrandLook;
  preview: ColorEdits;
  setPreview: (preview: ColorEdits) => void;
}

const OWN = 'Your own colors';

function Custom({ selected, open }: { selected: boolean; open: () => void }) {
  return (
    <button
      type="button"
      aria-label={OWN}
      aria-pressed={selected}
      aria-haspopup="dialog"
      onClick={open}
    >
      <i>+</i>
      <span aria-hidden="true">{OWN}</span>
    </button>
  );
}

function Palettes({ brand, site, look, open, id }: Props & { open: () => void; id: string }) {
  const choices = palettesFor(site.found?.look);
  const selected = choices.find((choice) => sameLook(choice.look, look));
  return (
    <S.Palettes>
      <div role="radiogroup" aria-labelledby={id}>
        {choices.map((choice) => {
          const { mainColor, accentColor } = drawnLook(choice.look);
          return (
            <label key={choice.name}>
              <input
                type="radio"
                name={id}
                aria-label={choice.name}
                checked={choice === selected}
                onChange={() => brand.setLook(choice.look)}
              />
              <i
                style={{
                  background: `linear-gradient(135deg, ${mainColor} 0 58%, ${accentColor} 58%)`,
                }}
              />
              <span aria-hidden="true">{choice.name}</span>
            </label>
          );
        })}
      </div>
      <Custom selected={!selected} open={open} />
    </S.Palettes>
  );
}

function Rows({ look, open }: { look: BrandLook; open: (field: Field) => void }) {
  const pair = drawnLook(look);
  return (
    <>
      {(['mainColor', 'accentColor'] as const).map((key) => {
        const title = key === 'mainColor' ? 'Main color' : 'Second color';
        const value = pair[key];
        return (
          <FieldRow
            key={key}
            title={title}
            data-color={key}
            aria-label={title + ', ' + value}
            aria-haspopup="dialog"
            onClick={() => open(key)}
          >
            <S.Code>{value}</S.Code>
            <S.Swatch style={{ background: value }} />
          </FieldRow>
        );
      })}
    </>
  );
}

export function Colors(props: Props) {
  const { brand, look, site, preview, setPreview } = props;
  const id = useId();
  const anchor = useRef<HTMLDivElement>(null);
  const [field, setField] = useState<Field>();
  const close = () => {
    setPreview({});
    setField(undefined);
  };
  const done = () => {
    const [first, second] = Object.keys(preview) as Field[];
    if (first) {
      brand.setLook(look, second ? undefined : first);
    }
    close();
  };
  return (
    <S.Colors ref={anchor}>
      <span id={id}>Colors</span>
      <NotLiveYet unless={!brand.changes.includes('look')} />
      <Palettes {...props} id={id} open={() => setField('mainColor')} />
      <Rows look={look} open={setField} />
      {field && (
        <PickColors
          {...{ anchor, field, setField, look, close, done }}
          colors={site.found?.colors ?? []}
          change={(patch) => setPreview({ ...preview, ...patch })}
        />
      )}
    </S.Colors>
  );
}
