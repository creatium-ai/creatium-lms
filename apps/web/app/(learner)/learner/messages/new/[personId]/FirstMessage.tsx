'use client';

import type { MessagePerson } from '@open-lms/contracts';
import { useRouter } from 'next/navigation';
import type { JSX } from 'react';
import { conversationPath, NEW_MESSAGE_PATH } from '../../../../_ui/routes';
import { Composer } from '../../Composer';
import { MessagePage } from '../../MessagePage';
import { nameOf } from '../../words';

const BACK = { href: NEW_MESSAGE_PATH, label: 'Back to people' };

/** Says who can read it before anything is written. */
export function FirstMessage({ person }: { person: MessagePerson }): JSX.Element {
  const router = useRouter();
  return (
    <MessagePage title={nameOf(person)} back={BACK}>
      <Composer
        personId={person.id}
        sent={({ conversationId }) => router.replace(conversationPath(conversationId))}
      />
    </MessagePage>
  );
}
