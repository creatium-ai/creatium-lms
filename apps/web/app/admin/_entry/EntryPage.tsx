'use client';

import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { takeStateFocus } from '../_ui/state-focus';
import { AdminBackdrop } from './AdminBackdrop';
import { BrandName, type EntryBrand } from './BrandName';
import { ByWidth } from './ByWidth';
import { ENTRY_COPY as C } from './copy';
import * as S from './entry-styles';

export interface EntryPageProps {
  brand: EntryBrand;
  adminSignIn?: boolean;
  /** Names the card for a screen reader. */
  label: string;
  /** The heading, when it is not the promise to an admin. */
  title?: ReactNode;
  /** The heading on a phone, when it is not the same. */
  phoneTitle?: ReactNode;
  lead?: string;
  children: ReactNode;
}

const WIDE_TITLE = (
  <>
    {C.titleTop} <br />
    {C.titleEnd}
  </>
);

function PageHeading({
  title = WIDE_TITLE,
  phoneTitle = title,
  lead = C.lead,
}: EntryPageProps): JSX.Element {
  return (
    <>
      <S.Title>
        <ByWidth wide={title} phone={phoneTitle} />
      </S.Title>
      <S.Lead>{lead}</S.Lead>
    </>
  );
}

/** Admin sign-in puts its heading inside the card. Other pages keep the full introduction. */
export function EntryPage(props: EntryPageProps): JSX.Element {
  const { brand, label, children } = props;
  const main = useRef<HTMLElement>(null);
  // Signed out in the middle of work: focus would otherwise be lost along with the old page.
  useEffect(() => {
    if (takeStateFocus()) {
      main.current?.focus();
    }
  }, []);
  return (
    <S.Page ref={main} tabIndex={-1} data-admin-login={props.adminSignIn || undefined}>
      {props.adminSignIn && <AdminBackdrop />}
      <S.Column>
        <S.Logo>
          <BrandName {...brand} />
          {brand.picture === null ? null : <S.Product>{C.product}</S.Product>}
        </S.Logo>
        {!props.adminSignIn && <PageHeading {...props} />}
        <S.Card aria-label={label}>
          {props.adminSignIn && <S.LoginTitle>{props.title ?? C.adminSignIn}</S.LoginTitle>}
          {props.adminSignIn && props.lead && <p>{props.lead}</p>}
          {children}
        </S.Card>
      </S.Column>
    </S.Page>
  );
}
