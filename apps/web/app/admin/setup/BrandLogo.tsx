import { CloseIcon, IconButton } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { BookMark } from '../../_brand/BookMark';
import { ChooseButton, useDrop } from '../(shell)/brand/_screen/PictureButtons';
import type { BrandDraft } from '../(shell)/brand/_screen/use-brand';
import * as B from './brand-styles';
import { BRAND as C } from './copy';
import * as S from './setup-styles';

function TabIcon({ brand }: { brand: BrandDraft }) {
  const icon = brand.pictures.icon;
  if (!brand.unsaved.pictures.icon || !icon) {
    return null;
  }
  return (
    <B.TabIcon>
      <img src={icon} width={18} height={18} alt="Tab icon" />
      <span aria-hidden="true">Tab icon</span>
      <IconButton
        type="button"
        aria-label="Remove tab icon"
        disabled={brand.busy}
        onClick={() => brand.discardPicture('icon')}
      >
        <CloseIcon size={15} />
      </IconButton>
    </B.TabIcon>
  );
}

export function BrandLogo({ brand }: { brand: BrandDraft }): JSX.Element {
  const own = brand.pictures.logo;
  const take = (file: File) => brand.pick('logo', file);
  const drop = useDrop(take);
  const label = own ? C.changeLogo : C.upload;
  return (
    <div>
      <S.Label>
        {C.logo}
        <TabIcon brand={brand} />
      </S.Label>
      <ChooseButton
        label={label}
        onFile={take}
        render={(choose, reading) => (
          <B.LogoBox
            type="button"
            aria-label={label}
            disabled={brand.busy || reading}
            onClick={choose}
            {...drop}
          >
            {own ? (
              <img src={own} alt="" />
            ) : (
              <span>
                <BookMark size={28} />
                {C.upload}
              </span>
            )}
          </B.LogoBox>
        )}
      />
    </div>
  );
}
