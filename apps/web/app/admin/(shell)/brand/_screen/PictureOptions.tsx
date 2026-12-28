'use client';

import type { WebsiteLogo } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useId, useRef, useState, type JSX } from 'react';
import { useIsOnLight } from '../../../../_brand/logo-ground';
import { websiteFile } from './site-choice';
import * as S from './website-styles';

interface Props {
  items: readonly WebsiteLogo[];
  address: string;
  logo: boolean;
  name: string;
  choose: () => void;
  take: (file: File) => Promise<void>;
  reading: boolean;
}

function WebsiteLogoImage({ src }: { src: string }) {
  const light = useIsOnLight(src);
  return <img data-logo data-on-light={light || undefined} src={src} alt="" />;
}

interface Options extends Props {
  open: boolean;
  close: () => void;
  trigger: React.RefObject<HTMLButtonElement | null>;
}
function Gallery({
  items,
  logo,
  noun,
  selected,
  select,
  initial,
}: Pick<Props, 'items' | 'logo'> & {
  noun: string;
  selected: number;
  select: (index: number) => void;
  initial: React.RefObject<HTMLInputElement | null>;
}) {
  const group = useId();
  return (
    <S.Gallery role="radiogroup" aria-label={logo ? 'Website logos' : 'Website photos'}>
      {items.map((item, index) => {
        const src = 'data:' + item.contentType + ';base64,' + item.data;
        return (
          <label key={index}>
            <input
              type="radio"
              name={group}
              aria-label={noun + ' ' + (index + 1)}
              ref={selected === index ? initial : undefined}
              checked={selected === index}
              onChange={() => select(index)}
            />
            {logo ? <WebsiteLogoImage src={src} /> : <img src={src} alt="" />}
          </label>
        );
      })}
    </S.Gallery>
  );
}
function Picker({ items, logo, name, address, choose, take, open, close, trigger }: Options) {
  const [selected, select] = useState(0);
  const initial = useRef<HTMLInputElement>(null);
  const noun = logo ? 'logo' : 'picture';
  function confirm() {
    const item = items[selected];
    if (item) {
      close();
      void take(websiteFile(item));
    }
  }
  const upload = () => {
    close();
    choose();
  };
  const actions = (
    <>
      <Button variant="secondary" onClick={upload}>
        Upload a {noun}
      </Button>
      <Button onClick={confirm}>Use {noun}</Button>
    </>
  );
  const about = logo ? '' : ' Pick only pictures your company may use.';
  return (
    <S.Picker
      open={open}
      onClose={close}
      size="lg"
      phone="sheet"
      returnFocus={trigger}
      initialFocus={initial}
      title={logo ? 'Logo' : name + ' picture'}
      description={'From ' + address.trim() + '.' + about}
      actions={actions}
    >
      <Gallery {...{ items, logo, noun, selected, select, initial }} />
    </S.Picker>
  );
}
export function PictureOptions(props: Props): JSX.Element {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={trigger}
        variant="secondary"
        loading={props.reading}
        aria-label={'Change ' + props.name}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Change
      </Button>
      <Picker {...props} open={open} close={() => setOpen(false)} trigger={trigger} />
    </>
  );
}
