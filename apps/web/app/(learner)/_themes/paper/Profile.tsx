'use client';

import { initialsOf } from '@open-lms/maker-ui';
import type { JSX, KeyboardEvent } from 'react';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import type { LearnerPerson } from '../types';
import { useAccount, useSelf } from '../_shared/account-context';
import { DownloadMyData, NameDoubt, NameForm } from './parts';
import { NAME_COPY } from '../_shared/own-name-copy';
import styles from './profile.module.css';
import ui from './ui.module.css';
import { useNameButton } from '../_shared/use-name-button';
import { useOwnName, type OwnName } from '../_shared/use-own-name';

/** The name with its email, and a way to change it for whoever may. */
function Known({ own, email }: { own: OwnName; email: string | null }): JSX.Element {
  const account = useAccount();
  const button = useNameButton(own.editing);
  if (own.editing) {
    return (
      <NameForm own={own}>
        {email === null ? null : <p className={styles.email}>{email}</p>}
      </NameForm>
    );
  }
  return (
    <>
      <div className={styles.who}>
        <h2>{own.name}</h2>
        {email === null ? null : <p className={styles.email}>{email}</p>}
        <NameDoubt own={own} />
        <DownloadMyData />
      </div>
      {account?.canChangeName ? (
        <button
          ref={button}
          type="button"
          className={`${ui.button} ${styles.edit}`}
          aria-label={NAME_COPY.edit}
          onClick={own.edit}
        >
          Edit
        </button>
      ) : null}
    </>
  );
}

function Card({ person }: { person: LearnerPerson }): JSX.Element {
  const email = useAccount()?.email;
  const own = useOwnName(person.name, email);
  const onKeyDown = ({ key }: KeyboardEvent): void => {
    if (key === 'Escape') {
      own.cancel();
    }
  };
  return (
    <section
      className={styles.card}
      aria-label="Your profile"
      data-editing={own.editing || undefined}
      onKeyDown={onKeyDown}
    >
      <span className={styles.face} aria-hidden="true">
        {initialsOf(own.name)}
      </span>
      {/* Someone without a name goes by their email, which then shows once. */}
      <Known own={own} email={email === undefined || email === own.name ? null : email} />
      <VisuallyHidden role="status">{own.said}</VisuallyHidden>
    </section>
  );
}

/** Who is signed in, as the frame knows them. */
export function Profile(): JSX.Element | null {
  const person = useSelf();
  return person === null ? null : <Card person={person} />;
}
