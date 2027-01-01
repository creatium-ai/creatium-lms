'use client';

import { styled } from '@mui/material/styles';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type JSX } from 'react';
import type { AuthPaths } from '../../admin/_ui/StateActions';
import type { JoinWithCode } from '../_courses/join-code';
import type { Enroll, OfferList, ShownOffer, WayNow } from '../_courses/offers';
import { useOffers } from '../_courses/use-offers';
import { WithCodes } from '../_courses/WithCodes';
import { EnrollButton, EnrollNote } from '../_themes/_shared/Enroll';
import { JoinCourse } from '../_themes/_shared/JoinCode';
import { LearnerMessage } from '../_ui/LearnerMessage';
import { MAIN_ID } from '../_ui/routes';

interface Props {
  courseId: string;
  /** The course, or nothing when it is not listed and its code opens it. */
  offers: OfferList;
  enroll: Enroll;
  join: JoinWithCode;
  paths: AuthPaths;
}

/** Only marks the course for the focus: the message stands in the page as any other does. */
const Around = styled('div')({ display: 'contents' });

const ASK_FOR_CODE = 'Ask the person who runs your courses for it.';

const WORDS: Readonly<Record<WayNow, (title: string) => string>> = {
  open: (title) => `You can enroll in “${title}” yourself.`,
  code: (title) => `You can join “${title}” with its code. ${ASK_FOR_CODE}`,
  ask: (title) => `You can ask to join “${title}”. You get a notification when someone answers.`,
  waitlist: (title) => `“${title}” is full. Join the waitlist to get the next free place.`,
  requested: (title) =>
    `You asked to join “${title}”. You get a notification when someone answers.`,
  waitlisted: (title) => `“${title}” is full. You are on the waitlist and get the next free place.`,
};

const wayOf = ({ way, needsCode }: ShownOffer): WayNow => way ?? (needsCode ? 'code' : 'open');

/** The course opens in place of this page once it is theirs, and so does word that it is gone. */
function useOpened(offer: ShownOffer | undefined): void {
  const router = useRouter();
  const isTheirs = offer !== undefined && offer.row !== null;
  const isOver = isTheirs || offer?.state === 'unavailable';
  useEffect(() => {
    if (isOver) {
      // The button goes away with this page, so the focus waits where the course will be.
      document.getElementById(MAIN_ID)?.focus({ preventScroll: true });
      router.refresh();
    }
  }, [isOver, router]);
}

/** In place of a course they are not enrolled in: the same way in as on the page with all courses. */
export function JoinFromLink({ courseId, offers, enroll, join, paths }: Props): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const { shown, join: onEnroll } = useOffers({ root, offers, enroll, own: [] });
  const [offer] = shown;
  useOpened(offer);
  const now: ShownOffer | undefined = offer?.row ? { ...offer, state: 'waiting' } : offer;
  const first = now ? (
    <>
      <EnrollButton
        offer={now}
        onEnroll={(id, button) => void onEnroll(id, button)}
        // The message draws its own buttons.
        className=""
      />
      <EnrollNote state={now.state} way={now.way} />
    </>
  ) : (
    <JoinCourse course={{ id: courseId }} />
  );
  const body = now
    ? WORDS[wayOf(now)](now.title)
    : `You can join it with its code. ${ASK_FOR_CODE}`;
  return (
    <WithCodes join={join} hasCodes>
      <Around ref={root}>
        <Around data-course={courseId}>
          <LearnerMessage kind="not_enrolled" body={body} first={first} {...paths} />
        </Around>
      </Around>
    </WithCodes>
  );
}
