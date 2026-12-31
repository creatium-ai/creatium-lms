'use client';

import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { EarnedCertificate } from '../_certificates/EarnedCertificate';
import { SurveyCard } from '../_survey/SurveyCard';
import { useCalls } from './calls';
import { Under } from './look';
import { allDone, isCourseDone, isMarkedDone, isSingle, type Place } from './outline-model';

/** What the course asks, on the page of a lesson that is done, once the course is. */
export function Survey({ outline, place }: { outline: MyOutline; place: Place }): JSX.Element {
  const isFinished = allDone(outline) || isMarkedDone(outline);
  const isDone = isFinished && (isSingle(outline) || place.item.state === 'completed');
  return <SurveyCard courseId={outline.courseId} isDone={isDone} />;
}

/** Once the course is done. While it is taken again, only where the lesson is all of the course. */
function useCertificate(outline: MyOutline): JSX.Element | null {
  const { earns } = useCalls();
  const { courseId, available } = outline;
  const renewing = outline.renewing === true && isSingle(outline);
  return earns && (renewing || isCourseDone(outline)) ? (
    <EarnedCertificate {...{ courseId, renewing }} opens={available} />
  ) : null;
}

export const CourseCertificate = ({ outline }: { outline: MyOutline }): JSX.Element | null =>
  useCertificate(outline);

/** A frame shows the player alone, without what comes after the lesson. */
export function FramedCertificate({ outline }: { outline: MyOutline }): JSX.Element | null {
  const certificate = useCertificate(outline);
  return certificate && <Under>{certificate}</Under>;
}
