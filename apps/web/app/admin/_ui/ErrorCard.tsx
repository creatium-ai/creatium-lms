'use client';

import { useEffect, type JSX } from 'react';
import { toSafeReference } from '../../_api/reference';
import { useTexts } from '../../_language/LanguageProvider';
import { RetryButton } from './StateActions';
import { MessageCard } from './StateCard';
import { STATE_COPY } from './state-copy';
import { MESSAGE_WORDS, STATE_WORDS } from './words';

export interface ErrorCardProps {
  error: unknown;
  retry: () => void;
}

const digestOf = (error: unknown): string | null =>
  error instanceof Error && 'digest' in error ? toSafeReference(error.digest) : null;

/** An unexpected failure while drawing a page. Shows the server's reference, never the error. */
export function ErrorCard({ error, retry }: ErrorCardProps): JSX.Element {
  useEffect(() => console.error(error), [error]);
  const reference = digestOf(error);
  const { withReference } = useTexts(MESSAGE_WORDS);
  const { title, body } = useTexts(STATE_WORDS).error;
  return (
    <MessageCard
      icon={STATE_COPY.error.icon}
      title={title}
      body={reference ? withReference : body}
      reference={reference}
      actions={<RetryButton onRetry={retry} />}
    />
  );
}
