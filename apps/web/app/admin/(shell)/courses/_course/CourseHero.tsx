'use client';

import { CopyButton, Notice } from '@open-lms/maker-ui';
import { useState, type JSX } from 'react';
import { LIVE_COPY, SEE_AS_LEARNER } from '../_copy/courses';
import { useCoursePicture } from '../_cover/useCoursePicture';
import { Said } from '../_assigned/Said';
import { EnrolPeople } from '../_enrol/EnrolPeople';
import { CourseActions, type CourseActionsProps } from './CourseActions';
import * as S from './hero-styles';
import { asLearnerPath } from './model';
import { PublishControl } from './PublishControl';
import type { CopyLink } from './useCopyLink';
import { nextWay } from './ways';

export interface CourseHeroProps extends CourseActionsProps {
  /** Opens the enroll dialog with the page. */
  enrolNow: boolean;
  copying: CopyLink;
  refused: string | null;
}

/** A published course goes to people; a draft leads to what it still needs, or to its last step. */
function HeroActions(props: CourseHeroProps & { onSaid: (text: string) => void }): JSX.Element {
  const { course, state, abilities, enrolNow, copying } = props;
  const next = nextWay(course, state);
  if (state !== 'published') {
    return next ? (
      <S.WayLink href={next.href}>{next.label}</S.WayLink>
    ) : (
      <PublishControl id={course.id} state={state} />
    );
  }
  return (
    <>
      {abilities.enrol ? (
        <EnrolPeople course={course} startOpen={enrolNow} onSaid={props.onSaid} />
      ) : null}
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
  const { title, description } = props.course;
  const about = description?.trim();
  const [said, setSaid] = useState<string | null>(null);
  return (
    <S.Hero>
      <S.Picture src={useCoursePicture(props.course)} alt="" />
      <S.Words>
        <S.Name data-size={sizeOf(title)}>{title}</S.Name>
        {about ? <S.About>{about}</S.About> : null}
        <CourseActions {...props}>
          <HeroActions {...props} onSaid={setSaid} />
          {props.abilities.manageCourses && props.state !== 'no_content' ? (
            <S.LookLink href={asLearnerPath(props.course.id)}>{SEE_AS_LEARNER}</S.LookLink>
          ) : null}
        </CourseActions>
        <S.Outcome>
          {props.state === 'published' && props.refused ? (
            <div role="alert">
              <Notice tone="warning">{props.refused}</Notice>
            </div>
          ) : null}
          <Said text={said} />
        </S.Outcome>
      </S.Words>
    </S.Hero>
  );
}
