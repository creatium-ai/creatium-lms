'use client';

import { usePathname } from 'next/navigation';
import { Suspense, use, type JSX } from 'react';
import { keepQuery } from '../_ui/StateActions';
import { ENTRY_COPY as C, GOOGLE_COPY, GOOGLE_PATH } from './copy';
import * as S from './entry-styles';
import { GoogleMark } from './GoogleMark';

export interface GoogleFormProps {
  /** For a button that stands inside another form. */
  id?: string;
  /** The page to open afterwards. Left out: the page they are on. */
  returnTo?: string;
  signUp?: boolean;
  /** The token of the invite whose page this is. */
  invite?: string;
  company?: string;
  children?: JSX.Element;
}

/** A plain form, so it works before any script has loaded. What was typed is not sent along. */
export function GoogleForm(props: GoogleFormProps): JSX.Element {
  const { id, returnTo, children, ...rest } = props;
  const more = { signUp: rest.signUp ? '1' : '', invite: rest.invite, company: rest.company };
  const pathname = usePathname();
  return (
    <form
      id={id}
      hidden={children === undefined}
      action={GOOGLE_PATH}
      method="post"
      onSubmit={returnTo === undefined ? keepQuery : undefined}
    >
      <input type="hidden" name="returnTo" value={returnTo ?? pathname} />
      {/* Without it, the page with its filters is the one to go back to. */}
      {returnTo === undefined ? null : <input type="hidden" name="from" value={pathname} />}
      {Object.entries(more).map(([name, value]) =>
        value ? <input key={name} type="hidden" name={name} value={value} /> : null,
      )}
      {children}
    </form>
  );
}

export const GoogleButton = ({ form }: { form?: string }): JSX.Element => (
  <S.GoogleButton type="submit" form={form}>
    <GoogleMark />
    {GOOGLE_COPY.button}
  </S.GoogleButton>
);

export interface Offered {
  /** Whether this install has set Google up. It appears when that is known. */
  google: Promise<boolean>;
}

function Shown({ google, children }: Offered & { children: JSX.Element }): JSX.Element | null {
  return use(google) ? (
    <>
      <S.Or>{C.or}</S.Or>
      {children}
    </>
  ) : null;
}

/** The "or" line and the button, only where Google is set up. */
export const IfGoogle = (props: Offered & { children: JSX.Element }): JSX.Element => (
  <Suspense fallback={null}>
    <Shown {...props} />
  </Suspense>
);

/** The same, as a form of its own. */
export const GoogleWay = ({ google, ...form }: Offered & GoogleFormProps): JSX.Element => (
  <IfGoogle google={google}>
    <GoogleForm {...form}>
      <GoogleButton />
    </GoogleForm>
  </IfGoogle>
);
