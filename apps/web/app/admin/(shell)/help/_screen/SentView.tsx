'use client';

import { AlertIcon, CheckIcon } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import * as S from './styles';
import { WriteTo } from './WriteTo';

export interface SentViewProps {
  replyTo: string;
  /** Set when the question was kept but no email went out. */
  writeTo?: string;
}

/** What came of sending. It takes the place of the form, so the heading takes the focus. */
export function SentView({ replyTo, writeTo }: SentViewProps): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const failed = writeTo !== undefined;
  return (
    <S.Panel>
      <S.Outcome>
        <S.Mark data-tone={failed ? 'warning' : undefined} aria-hidden="true">
          {failed ? <AlertIcon size={24} /> : <CheckIcon size={24} />}
        </S.Mark>
        <div>
          <S.OutcomeTitle ref={heading} tabIndex={-1}>
            {failed ? 'Saved, but not sent' : 'Question sent'}
          </S.OutcomeTitle>
          <S.Reply>
            {failed ? (
              'The email did not go out.'
            ) : (
              <>
                Reply to <strong>{replyTo}</strong>
              </>
            )}
          </S.Reply>
        </div>
      </S.Outcome>
      {failed ? <WriteTo address={writeTo} /> : null}
    </S.Panel>
  );
}
