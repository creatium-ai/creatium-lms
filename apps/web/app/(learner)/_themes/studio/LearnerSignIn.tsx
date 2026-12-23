'use client';

import { useEffect, useRef, type JSX, type ReactNode } from 'react';
import { BrandName, type EntryBrand } from '../../../admin/_entry/BrandName';
import { ENTRY_COPY } from '../../../admin/_entry/copy';
import type { SignInWords } from '../../../admin/_entry/sign-in-words';
import { keepQuery } from '../../../admin/_ui/StateActions';
import { takeStateFocus } from '../../../admin/_ui/state-focus';
import shell from './shell.module.css';
import styles from './learner-sign-in.module.css';

interface Props {
  inviteEmail?: string | undefined;
  brand: EntryBrand;
  path: string;
  returnTo: string;
  own: SignInWords;
  submit: ReactNode;
  children: ReactNode;
}

/** Only public installation branding is available before the learner signs in. */
export function LearnerSignIn(props: Props): JSX.Element {
  const { inviteEmail, brand, path, returnTo, own, submit, children } = props;
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    if (takeStateFocus()) {
      main.current?.focus();
    }
  }, []);
  return (
    <main className={`${shell.shell} ${styles.page}`} ref={main} tabIndex={-1}>
      <div className={styles.brand}>
        <BrandName {...brand} />
        {brand.picture && <small>{ENTRY_COPY.product}</small>}
      </div>
      <section className={styles.card} aria-labelledby="learner-sign-in-title">
        <h1 id="learner-sign-in-title">{own.title ?? 'Welcome back!'}</h1>
        {own.lead && <p>{own.lead}</p>}
        <form action={path} method="post" onSubmit={inviteEmail ? undefined : keepQuery}>
          <input type="hidden" name="returnTo" value={returnTo} />
          <label className={styles.field}>
            <input
              defaultValue={inviteEmail}
              readOnly={!!inviteEmail}
              type="email"
              name="email"
              autoComplete="email"
              placeholder=" "
            />
            <span>Email</span>
          </label>
          <button type="submit" className={styles.submit}>
            {submit}
          </button>
        </form>
        {children}
        {!inviteEmail && <p>{ENTRY_COPY.learnerNoAccount}</p>}
      </section>
    </main>
  );
}
