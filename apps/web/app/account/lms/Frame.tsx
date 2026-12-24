'use client';

import type { BrandLook } from '@open-lms/contracts';
import { ChevronLeftIcon, PageHeader } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import type { EntryBrand } from '../../admin/_entry/BrandName';
import { AdminTheme } from '../../admin/_look/AdminTheme';
import { CornerBrand } from '../../admin/_ui/CornerBrand';
import { COPY } from './copy';
import * as S from './styles';

export interface FrameProps {
  look: BrandLook | null;
  brand: EntryBrand;
  back: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
}

/** A page about the account, so it stands outside the menu of any one LMS. */
export function Frame(props: FrameProps): JSX.Element {
  const { look, brand, back, title, actions, children } = props;
  return (
    <AdminTheme look={look}>
      <S.Page>
        <CornerBrand logo={null} brand={brand} />
        <S.Column>
          <S.Back href={back}>
            <ChevronLeftIcon size={18} />
            {COPY.back}
          </S.Back>
          <PageHeader title={title} actions={actions} />
          {children}
        </S.Column>
      </S.Page>
    </AdminTheme>
  );
}
