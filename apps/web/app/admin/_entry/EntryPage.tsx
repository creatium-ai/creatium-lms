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
import { useTexts } from '../../_language/LanguageProvider';
import { AdminTheme } from '../_look/AdminTheme';
import { takeStateFocus } from '../_ui/state-focus';
import { BrandName, type EntryBrand } from './BrandName';
import * as S from './entry-styles';
import { SIGN_IN_PHOTO } from './photo';
import { ENTRY_WORDS } from './words';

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

/**
 * Has the browser keep the company's look for Keycloak's pages, which come next and are drawn in it.
 * Asked in the same way as their company-look.js does, or the browser would not use this answer.
 */
function useLookReady(address: string | undefined): void {
  useEffect(() => {
    if (address) {
      // Read to its end, or it may not be kept. Without it those pages only take longer.
      void fetch(address, { credentials: 'omit', cache: 'reload' })
        .then((answer) => answer.text())
        .catch(() => undefined);
    }
  }, [address]);
}

/** The frame of sign-in and of the admin's sign-up: the photo and one card. */
export function EntryPage(props: EntryPageProps): JSX.Element {
  const C = useTexts(ENTRY_WORDS);
  const { brand, label, title = C.title, lead = C.lead, children } = props;
  const main = useRef<HTMLElement>(null);
  const stockLook = brand.photo ? null : (brand.look ?? null);
  useLookReady(brand.lookAt);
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
