'use client';

import { CopyButton } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { LIVE_COPY } from '../_copy/courses';
import { useCoursePicture } from '../_cover/useCoursePicture';
import { EnrolPeople } from '../_enrol/EnrolPeople';
import * as S from './hero-styles';
import type { CourseState } from './model';
import { PublishControl } from './PublishControl';
import type { CopyLink } from './useCopyLink';
import type { Publishing } from './usePublish';
import { nextWay } from './ways';

export interface CourseHeroProps {
  course: Course;
  state: CourseState;
  /** Offers enrolling people, for someone who may, once there is something for them to open. */
  enrol: boolean;
  /** Opens the enroll dialog with the page. */
  enrolNow: boolean;
  publishing: Publishing;
  copying: CopyLink;
}

/** A published course goes to people; a draft leads to what it still needs, or to its last step. */
function HeroActions(props: CourseHeroProps): JSX.Element {
  const { course, state, enrol, enrolNow, publishing, copying } = props;
  const next = nextWay(course, state);
  if (state !== 'published') {
    return next ? (
      <S.WayLink href={next.href}>{next.label}</S.WayLink>
    ) : (
      <PublishControl id={course.id} state={state} publishing={publishing} />
    );
  }
  return (
    <>
      {enrol ? <EnrolPeople course={course} startOpen={enrolNow} /> : null}
      <CopyButton {...copying} label={LIVE_COPY.copyLink} copiedLabel={LIVE_COPY.copied} />
    </>
  );
}

const LONG = 32;
const VERY_LONG = 70;

const sizeOf = (title: string): 'long' | 'longest' | undefined => {
  if (title.length <= LONG) {
    return undefined;
  }
  return title.length > VERY_LONG ? 'longest' : 'long';
};

/** The course's name and what to do next, on its picture, which fades out behind the words. */
export function CourseHero(props: CourseHeroProps): JSX.Element {
  const { title, description, thumbnailUrl } = props.course;
  const about = description?.trim();
  return (
    <S.Hero>
      <S.Picture src={useCoursePicture({ title, thumbnailUrl })} alt="" />
      <S.Words>
        <S.Name data-size={sizeOf(title)}>{title}</S.Name>
        {about ? <S.About>{about}</S.About> : null}
        <S.Actions>
          <HeroActions {...props} />
        </S.Actions>
      </S.Words>
    </S.Hero>
  );
}
