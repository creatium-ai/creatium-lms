'use client';

import type { BrandLook } from '@open-lms/contracts';
import { PlusIcon } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { NEW_LMS_PATH, MY_LMS_TITLE, NEW_LMS_TITLE } from '../../_lms/paths';
import { LmsList } from '../../_lms/LmsList';
import type { LmsRow } from '../../_lms/row';
import type { EntryBrand } from '../../admin/_entry/BrandName';
import { Frame } from './Frame';
import * as S from './styles';

export interface MyLmsScreenProps {
  look: BrandLook | null;
  brand: EntryBrand;
  back: string;
  items: readonly LmsRow[];
  canCreate: boolean;
}

/** Every LMS the account belongs to. One press opens it. */
export function MyLmsScreen(props: MyLmsScreenProps): JSX.Element {
  const { look, brand, back, items, canCreate } = props;
  return (
    <Frame
      look={look}
      brand={brand}
      back={back}
      title={MY_LMS_TITLE}
      actions={
        canCreate ? (
          <S.New href={NEW_LMS_PATH}>
            <PlusIcon size={18} />
            {NEW_LMS_TITLE}
          </S.New>
        ) : undefined
      }
    >
      <LmsList items={items} />
    </Frame>
  );
}
