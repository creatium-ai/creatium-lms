'use client';

import {
  useEffect,
  useRef,
  type CSSProperties,
  type JSX,
  type ReactNode,
  type RefObject,
} from 'react';
import { CoverLight } from '../../_brand/CoverLight';
import { hasCompanyLook } from '../../_brand/palette';
import { AdminTheme } from '../_look/AdminTheme';
import { takeStateFocus } from '../_ui/state-focus';
import { BrandName, type EntryBrand } from './BrandName';
import { ENTRY_COPY as C } from './copy';
import * as S from './entry-styles';
import { SIGN_IN_PHOTO } from './photo';

export interface EntryPageProps {
  brand: EntryBrand;
  /** Names the card for a screen reader. */
  label: string;
  /** The heading, when it is not the usual welcome. */
  title?: ReactNode;
  lead?: ReactNode;
  /** Set to put the focus on the heading, where one page has several screens. */
  heading?: RefObject<HTMLHeadingElement | null>;
  children: ReactNode;
}

/** The photo behind the card, as the page's style reads it. */
const photoOf = ({ photo }: EntryBrand): CSSProperties =>
  ({ '--entry-photo': `url("${photo ?? SIGN_IN_PHOTO}")` }) as CSSProperties;

/** The frame of sign-in and of the admin's sign-up: the photo and one card. */
export function EntryPage(props: EntryPageProps): JSX.Element {
  const { brand, label, title = C.title, lead = C.lead, children } = props;
  const main = useRef<HTMLElement>(null);
  const stockLook = brand.photo ? null : (brand.look ?? null);
  // Signed out in the middle of work: focus would otherwise be lost along with the old page.
  useEffect(() => {
    if (takeStateFocus()) {
      main.current?.focus();
    }
  }, []);
  return (
    <AdminTheme look={brand.look ?? null}>
      <S.Page
        ref={main}
        tabIndex={-1}
        style={photoOf(brand)}
        data-shared-entry={hasCompanyLook(stockLook) || undefined}
      >
        <CoverLight look={stockLook} />
        <S.Card aria-label={label}>
          <S.Logo>
            <BrandName {...brand} markSize={26} />
          </S.Logo>
          <S.Head>
            <S.Title ref={props.heading} tabIndex={props.heading ? -1 : undefined}>
              {title}
            </S.Title>
            {lead === '' ? null : <S.Lead>{lead}</S.Lead>}
          </S.Head>
          {children}
        </S.Card>
      </S.Page>
    </AdminTheme>
  );
}
