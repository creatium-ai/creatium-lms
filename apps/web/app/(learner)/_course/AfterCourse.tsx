'use client';

import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { CourseNews } from '../_announcements/CourseNews';
import { EarnedBadges } from '../_certificates/EarnedBadges';
import { EarnedCertificate } from '../_certificates/EarnedCertificate';
import { SurveyCard } from '../_survey/SurveyCard';
import { useCalls } from './calls';
import { Under } from './look';
import { allDone, isCourseDone, isMarkedDone, isSingle, type Place } from './outline-model';

/** Once all required lessons are done, feedback is available on optional lessons too. */
export function Survey({ outline, place }: { outline: MyOutline; place: Place }): JSX.Element {
  const marked = isMarkedDone(outline) && (isSingle(outline) || place.item.state === 'completed');
  const isDone = allDone(outline) || marked;
  return <SurveyCard courseId={outline.courseId} isDone={isDone} />;
}

/** Once the course is done. While it is taken again, only where the lesson is all of the course. */
function useCertificate(outline: MyOutline): JSX.Element | null {
  const { earns } = useCalls();
  const { courseId, available } = outline;
  const renewing = outline.renewing === true && isSingle(outline);
  return earns && (renewing || isCourseDone(outline)) ? (
    <>
      <EarnedCertificate {...{ courseId, renewing }} opens={available} />
      <EarnedBadges courseId={courseId} />
    </>
  ) : null;
}

export const CourseCertificate = ({ outline }: { outline: MyOutline }): JSX.Element | null =>
  useCertificate(outline);

/** A frame shows the player alone, without what comes after the lesson. */
export function FramedCertificate({ outline }: { outline: MyOutline }): JSX.Element | null {
  const certificate = useCertificate(outline);
  return certificate && <Under>{certificate}</Under>;
}

/** A course of one lesson has no page but that lesson, so the line about its news stands under it. */
export const FramedNews = (): JSX.Element => (
  <Under>
    <CourseNews line />
  </Under>
);
