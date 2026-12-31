'use client';

import type { JSX } from 'react';
import type { MyOutline } from '../../_api/my-outline';
import { CourseNews } from '../_announcements/CourseNews';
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

/** A frame shows the player alone, without what comes after the lesson. */
export function FramedCertificate({ outline }: { outline: MyOutline }): JSX.Element | null {
  const { earns } = useCalls();
  return earns && isCourseDone(outline) ? (
    <Under>
      <EarnedCertificate courseId={outline.courseId} />
    </Under>
  ) : null;
}

/** A course of one lesson has no page but that lesson, so the line about its news stands under it. */
export const FramedNews = (): JSX.Element => (
  <Under>
    <CourseNews line />
  </Under>
);
