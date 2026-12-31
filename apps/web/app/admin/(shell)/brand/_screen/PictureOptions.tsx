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
  reset?: () => void;
  resetLabel: string;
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
interface ActionProps {
  options: Options;
  selected: number;
  noun: string;
}
function Actions({ options, selected, noun }: ActionProps) {
  const { items, close, take, choose, reset, resetLabel } = options;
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
  return (
    <>
      <Button variant={items.length ? 'secondary' : 'primary'} onClick={upload}>
        Upload a {noun}
      </Button>
      {!!items.length && <Button onClick={confirm}>Use {noun}</Button>}
      {reset && (
        <Button
          variant="tertiary"
          aria-label={resetLabel}
          onClick={() => {
            close();
            reset();
          }}
        >
          Reset
        </Button>
      )}
    </>
  );
}
export function PictureOptions(options: Options): JSX.Element {
  const { items, logo, name, address, open, close, trigger } = options;
  const [selected, select] = useState(0);
  const initial = useRef<HTMLInputElement>(null);
  const noun = logo ? 'logo' : 'picture';
  const about = logo ? '' : ' Pick only pictures your company may use.';
  return (
    <S.Picker
      open={open}
      onClose={close}
      size="lg"
      phone="sheet"
      returnFocus={trigger}
      initialFocus={initial}
      title={name}
      description={items.length ? 'From ' + address.trim() + '.' + about : undefined}
      actions={<Actions {...{ options, selected, noun }} />}
    >
      {items.length ? (
        <Gallery {...{ items, logo, noun, selected, select, initial }} />
      ) : (
        <span>Upload a replacement or reset to the original.</span>
      )}
    </S.Picker>
  );
}
