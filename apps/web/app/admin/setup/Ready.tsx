'use client';

import { CopyButton } from '@open-lms/maker-ui';
import type { JSX, RefObject } from 'react';
import { ADD_PATH, COURSES_PATH } from '../(shell)/courses/_list/list-state';
import { ADMIN_HOME } from '../_menu/menu';
import { READY as C } from './copy';
import { CourseNote } from './CourseNote';
import type { Given } from './give-course';
import { LmsPreview, type LmsPreviewProps } from './LmsPreview';
import { NotSaved } from './NotSaved';
import * as R from './ready-styles';
import { Title } from './setup-styles';
import type { Kept } from './steps';
import type { NameDraft } from './useName';
import type { SetupBrand } from './useSetupBrand';

export interface ReadyProps {
  heading: RefObject<HTMLHeadingElement | null>;
  name: NameDraft;
  brand: SetupBrand;
  preview: Pick<LmsPreviewProps, 'company' | 'person' | 'firstName'>;
  standard: string | null;
  address: string | null;
  kept: Kept;
  /** What became of the course for the people who were invited. */
  given?: Given;
}

const OPEN = { href: ADMIN_HOME, words: C.open };

/** The next thing to do comes first: their own course, or the sample they just added. */
function waysOn({ start, course }: Kept) {
  if (start === 'create') {
    return { main: { href: ADD_PATH, words: C.create }, other: OPEN };
  }
  return course
    ? { main: { href: `${COURSES_PATH}/${course}`, words: C.sample }, other: OPEN }
    : { main: OPEN, other: { href: ADD_PATH, words: C.another } };
}

/** The company's own LMS, its address and the way in. */
export function Ready(props: ReadyProps): JSX.Element {
  const { heading, name, brand, preview, standard, address, kept, given } = props;
  const { main, other } = waysOn(kept);
  return (
    <R.Middle>
      <R.Card>
        <R.Frame>
          <LmsPreview
            {...preview}
            logo={brand.pictures.logo}
            look={brand.look}
            picture={brand.pictures.background ?? standard}
            large
          />
        </R.Frame>
        <Title ref={heading} tabIndex={-1}>
          {C.title}
        </Title>
        <NotSaved name={name} brand={brand} heading={heading} />
        {address ? (
          <R.Address>
            <span>{address.replace(/^https?:\/\//, '')}</span>
            <CopyButton
              size="sm"
              variant="tertiary"
              text={address}
              label={C.copy}
              copiedLabel={C.copied}
            />
          </R.Address>
        ) : null}
        {given ? <CourseNote course={given} /> : null}
        <R.Ways>
          <R.Open href={main.href}>{main.words}</R.Open>
          <R.Other href={other.href}>{other.words}</R.Other>
        </R.Ways>
      </R.Card>
    </R.Middle>
  );
}
