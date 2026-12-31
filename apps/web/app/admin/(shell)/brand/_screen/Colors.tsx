'use client';

import { useId, useRef, useState } from 'react';
import type { BrandLook } from '@open-lms/contracts';
import { drawnLook, sameLook } from '../../../../_brand/palette';
import type { BrandDraft } from './use-brand';
import type { Website } from './use-website';
import { FieldRow } from './FieldRow';
import { NotLiveYet } from './LiveState';
import { palettesFor, previewLook, type ColorEdits } from './palettes';
import { PickColors } from './PickColors';
import { SaveNote } from './SaveNote';
import * as S from './color-styles';

type Field = keyof BrandLook;
interface Props {
  brand: BrandDraft;
  site: Website;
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

function Palettes({ brand, site, open, id }: Props & { open: () => void; id: string }) {
  const choices = palettesFor(site.found?.look);
  const selected = choices.find((choice) => sameLook(choice.look, brand.look));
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

/** The color picker. Each step in it shows on the page at once. */
function usePicker(brand: BrandDraft) {
  const [field, setField] = useState<Field>();
  const visit = useRef<ReturnType<BrandDraft['keepColors']>>(undefined);
  const touched = useRef(new Set<Field>());
  const open = (which: Field) => {
    visit.current = brand.keepColors();
    touched.current.clear();
    setField(which);
  };
  const change = (patch: ColorEdits) => {
    (Object.keys(patch) as Field[]).forEach((key) => touched.current.add(key));
    brand.setLook(previewLook(brand.look, patch, brand.explicitGold), patch);
  };
  const close = () => {
    setField(undefined);
    if (touched.current.size > 0) {
      void brand.saveNow();
    }
  };
  const cancel = () => {
    if (touched.current.size > 0) {
      visit.current?.([...touched.current]);
    }
    close();
  };
  return { field, setField, open, change, close, cancel };
}

export function Colors({ brand, site }: Props) {
  const id = useId();
  const anchor = useRef<HTMLDivElement>(null);
  const { field, open, ...picker } = usePicker(brand);
  return (
    <S.Colors ref={anchor}>
      <S.Head>
        <span id={id}>Colors</span>
        <SaveNote brand={brand} of="look" />
      </S.Head>
      <NotLiveYet unless={!brand.toPublish.includes('look')} />
      <Palettes {...{ brand, site, id }} open={() => open('mainColor')} />
      <Rows look={brand.look} open={open} />
      {field && (
        <PickColors
          {...{ anchor, field, ...picker }}
          look={brand.look}
          colors={site.found?.colors ?? []}
        />
      )}
    </S.Colors>
  );
}
