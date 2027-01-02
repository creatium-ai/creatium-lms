'use client';

import type { CourseRequest } from '@open-lms/contracts';
import { Checkbox } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { asksManager } from './copy';
import * as S from './requests-styles';

interface PersonProps {
  person: CourseRequest;
  ticked: boolean;
  /** Left out where there is only one: the buttons are about them then. */
  onTick?: (on: boolean) => void;
}

/** Somebody without a name goes by their email, which is not said twice. */
export function Person({ person, ticked, onTick }: PersonProps): JSX.Element {
  const name = person.name ?? person.email;
  const email = person.name === null ? undefined : person.email;
  const about = [email, person.manager && asksManager(person.manager)].filter(Boolean).join(' · ');
  return (
    <li>
      {onTick ? (
        <Checkbox
          row
          label={name}
          description={about || undefined}
          checked={ticked}
          onChange={onTick}
        />
      ) : (
        <S.One>
          <span>{name}</span>
          <S.Small>{about}</S.Small>
        </S.One>
      )}
    </li>
  );
}
