'use client';

import { PencilIcon, Spinner } from '@open-lms/maker-ui';
import { FieldRow } from './FieldRow';
import { Photo } from './theme-styles';
import { useId, useRef, useState, type JSX } from 'react';
import type { PictureKind } from '../../../../_api/brand';
import { COPY, resetNameOf } from './copy';
import { NotLiveYet } from './LiveState';
import { ChooseButton, useDrop } from './PictureButtons';
import { useIsOnLight } from '../../../../_brand/logo-ground';
import * as S from './styles';
import type { BrandDraft } from './use-brand';
import type { Website } from './use-website';
import { PictureOptions } from './PictureOptions';

export interface PictureRowProps {
  site: Website;
  brand: BrandDraft;
  kind: PictureKind;
  name: string;
  /** What is there while the organisation has none of its own. */
  original: string | null;
}

type ThumbProps = Pick<PictureRowProps, 'kind' | 'original'> & { own: string | null };

function Thumb({ kind, own, original }: ThumbProps): JSX.Element {
  const source = own ?? original;
  const isOnLight = useIsOnLight(kind === 'logo' ? own : null);
  return (
    <S.Thumb
      data-kind={kind}
      data-on-light={kind === 'icon' || isOnLight || undefined}
      data-original={(kind === 'logo' && !own) || undefined}
    >
      {source === null ? null : <img src={source} alt="" />}
    </S.Thumb>
  );
}

const photoLabel = (name: string, source: string | null) =>
  (source ? 'Change ' : 'Change standard ') + name.toLowerCase() + ' picture';

interface TriggerProps extends PictureRowProps {
  trigger: React.RefObject<HTMLButtonElement | null>;
  dialog: boolean;
  activate: () => void;
}
function Trigger({ kind, original, brand, name, trigger, dialog, activate }: TriggerProps) {
  const own = brand.pictures[kind];
  const source = own ?? original;
  const reading = brand.reading.includes(kind);
  const description = useId();
  const drop = useDrop((file) => brand.pick(kind, file));
  const marked = brand.changes.includes(kind);
  const control = {
    ...drop,
    ref: trigger,
    'aria-label': 'Change ' + name,
    'aria-describedby': marked ? description : undefined,
    'aria-busy': reading || undefined,
    'aria-haspopup': dialog ? ('dialog' as const) : undefined,
    onClick: activate,
  };
  const state = <NotLiveYet id={description} unless={!marked} />;
  return kind === 'logo' || kind === 'icon' ? (
    <FieldRow {...control} title={name}>
      <Thumb {...{ kind, own, original }} />
      {reading && <Spinner />}
      {state}
    </FieldRow>
  ) : (
    <Photo {...control} type="button" aria-label={photoLabel(name, source)}>
      {source ? <img data-kind={kind} alt="" src={source} /> : <i data-kind={kind}>Standard </i>}
      <span>
        {name}
        {reading ? <Spinner /> : <PencilIcon size={16} />}
      </span>
      {state}
    </Photo>
  );
}

/** One picture: how it looks now, its name and a way to change it. */
export function PictureRow(props: PictureRowProps): JSX.Element {
  const { brand, kind, name, site } = props;
  const choices = kind === 'logo' ? site.found?.logos : site.found?.photos;
  const items = kind === 'icon' ? undefined : choices;
  const own = brand.pictures[kind];
  const take = (file: File) => brand.pick(kind, file);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = !!items?.length || !!own;
  return (
    <ChooseButton
      label={COPY.change}
      of={name}
      onFile={take}
      render={(choose) => {
        return (
          <>
            <Trigger
              {...props}
              {...{ trigger, dialog }}
              activate={() => (dialog ? setOpen(true) : choose())}
            />
            {open && (
              <PictureOptions
                {...{ name, choose, take, trigger, open }}
                items={items ?? []}
                logo={kind === 'logo'}
                address={site.address}
                close={() => setOpen(false)}
                reset={own ? () => brand.remove(kind) : undefined}
                resetLabel={resetNameOf(kind)}
              />
            )}
          </>
        );
      }}
    />
  );
}
