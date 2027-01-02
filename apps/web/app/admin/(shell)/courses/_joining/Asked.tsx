'use client';

import type { AskedCourses } from '@open-lms/contracts';
import { Notice } from '@open-lms/maker-ui';
import { Suspense, use, type JSX } from 'react';
import { ActionLink } from '../../../_ui/parts';
import { peoplePath } from '../_course/model';
import { ASKED_COPY as C, moreCourses, requestsText } from './copy';
import * as S from './asked-styles';

interface Props {
  /** Null, or nothing in it, for someone who may not answer. */
  asked: Promise<AskedCourses | null> | null;
}

function Courses({ asked }: { asked: NonNullable<Props['asked']> }): JSX.Element | null {
  const found = use(asked);
  if (!found || found.courses.length === 0) {
    return null;
  }
  return (
    <Notice role="region" aria-label={C.title}>
      <b>{C.title}</b>
      <S.List>
        {found.courses.map(({ id, title, requests }) => (
          <li key={id}>
            <ActionLink href={peoplePath(id)}>{title}</ActionLink>
            <span>{requestsText(requests)}</span>
          </li>
        ))}
      </S.List>
      {found.more > 0 ? <S.More>{moreCourses(found.more)}</S.More> : null}
    </Notice>
  );
}

/** Says that people ask for courses, with the way to answer them. Nothing while nobody does. */
export const Asked = ({ asked }: Props): JSX.Element | null =>
  asked && (
    <Suspense fallback={null}>
      <Courses asked={asked} />
    </Suspense>
  );
