'use client';

import { ArrowRightIcon, Button } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { ActionForm } from './styles';

export interface ToSignInProps {
  /** Where sign-in lives. Handed in: the module that knows it is for the server only. */
  signInPath: string;
  /** The page to land on afterwards. */
  returnTo: string;
  /** Who is signing in, as a hint for the sign-in page. Left out when it is not known. */
  email?: string;
  /** Whose look the sign-in pages keep, where the page to land on does not say it. */
  company?: string;
  /** Only right after company sign-up or joining by invite. May travel with the email in a POST body only. */
  signInPass?: string;
  label: string;
  /** The press says yes to an invite, so our own server has to hear of it: see invite-consent. */
  agrees?: boolean;
  /** Goes on by itself once, when there is nothing left to read first. The button stays. */
  auto?: boolean;
}

/**
 * A plain form, so the one button works before any script has loaded, or with none at all. An
 * email goes in the body: servers write addresses to their logs.
 */
export function ToSignIn({
  signInPath,
  returnTo,
  email,
  company,
  signInPass,
  label,
  agrees,
  auto,
}: ToSignInProps): JSX.Element {
  const form = useRef<HTMLFormElement>(null);
  const gone = useRef(false);
  useEffect(() => {
    if (auto && !gone.current) {
      gone.current = true;
      form.current?.requestSubmit();
    }
  }, [auto]);
  return (
    <ActionForm
      ref={form}
      action={signInPath}
      method={email === undefined && !agrees ? 'get' : 'post'}
    >
      <input type="hidden" name="returnTo" value={returnTo} />
      {email === undefined ? null : <input type="hidden" name="email" value={email} />}
      {email && signInPass && <input type="hidden" name="signInPass" value={signInPass} />}
      {company === undefined ? null : <input type="hidden" name="company" value={company} />}
      <Button type="submit" size="lg" endIcon={<ArrowRightIcon />}>
        {label}
      </Button>
    </ActionForm>
  );
}
