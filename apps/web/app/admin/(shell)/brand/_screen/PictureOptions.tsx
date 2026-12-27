'use client';

import type { WebsitePictures } from '@open-lms/contracts';
import { Button } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import type { PictureKind } from '../../../../_api/brand';
import { useIsOnLight } from '../../../../_brand/logo-ground';
import { PICTURE_NAMES } from './copy';
import { websiteFile } from './site-choice';
import type { BrandDraft } from './use-brand';
import { Choices, Row, Rows } from './website-styles';

type Place = Exclude<PictureKind, 'logo'>;
interface Props {
  pictures: WebsitePictures;
  brand: BrandDraft;
  ownAddress?: boolean;
}

interface GalleryProps {
  items: WebsitePictures['logos'];
  brand: BrandDraft;
  kind: PictureKind;
}

function WebsiteLogo({ src }: { src: string }): JSX.Element {
  const onLight = useIsOnLight(src);
  return <img data-logo data-on-light={onLight || undefined} src={src} alt="" />;
}

function Gallery({ items, brand, kind }: GalleryProps): JSX.Element {
  const [working, setWorking] = useState(false);
  const logo = kind === 'logo';
  const name = logo ? 'logo' : PICTURE_NAMES[kind];
  const disabled = brand.busy || working;
  const choose = async (picture: WebsitePictures['logos'][number]) => {
    if (disabled) {
      return;
    }
    setWorking(true);
    try {
      await brand.pick(kind, websiteFile(picture));
    } finally {
      setWorking(false);
    }
  };
  return (
    <Choices role="group" aria-label={logo ? 'Website logos' : 'Website photos'}>
      {items.map((item, index) => (
        <button
          type="button"
          key={index}
          aria-disabled={disabled}
          aria-label={
            'Use ' + (logo ? 'logo ' : 'photo ') + (index + 1) + (logo ? '' : ' for ' + name)
          }
          onClick={() => void choose(item)}
        >
          {logo ? (
            <WebsiteLogo src={'data:' + item.contentType + ';base64,' + item.data} />
          ) : (
            <img src={'data:' + item.contentType + ';base64,' + item.data} alt="" />
          )}
        </button>
      ))}
    </Choices>
  );
}

export function PictureOptions({ pictures, brand, ownAddress }: Props): JSX.Element {
  const [place, setPlace] = useState<Place>('adminHome');
  const places: Place[] = ownAddress
    ? ['adminHome', 'background', 'signIn']
    : ['adminHome', 'background'];
  const { logos, photos } = pictures;
  if (!logos.length && !photos.length) {
    return <p role="status">No pictures found. You can upload your own below.</p>;
  }
  return (
    <Rows>
      <p>Only choose pictures your company has permission to use.</p>
      {logos.length > 0 && (
        <>
          <strong>Choose a logo</strong>
          <Gallery items={logos} kind="logo" brand={brand} />
        </>
      )}
      {photos.length > 0 && (
        <>
          <strong>Where should the photo appear?</strong>
          <Row>
            {places.map((kind) => (
              <Button
                key={kind}
                size="sm"
                variant={place === kind ? 'primary' : 'secondary'}
                aria-pressed={place === kind}
                onClick={() => setPlace(kind)}
              >
                {PICTURE_NAMES[kind]}
              </Button>
            ))}
          </Row>
          <Gallery items={photos} kind={place} brand={brand} />
        </>
      )}
    </Rows>
  );
}
