'use client';

import { styled } from '@mui/material/styles';
import { CourseParams } from '@open-lms/contracts';
import { useEffect, useState, type JSX } from 'react';
import { BadgePicture } from '../../_badges/BadgePicture';
import { CourseBadges } from '../../_badges/course-badges';
import { badgePictureAddress } from '../../_badges/picture-address';
import { pageLms } from '../../_lms/page-lms';
import { forLms } from '../../_lms/page-param';

/** As the line of the certificate, which it stands next to. */
const Line = styled('div')(({ theme }) => ({
  ...theme.typography.bodySm,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: `${theme.maker.space.xs}px ${theme.maker.space.sm}px`,
  marginTop: 12,
  color: theme.maker.text.secondary,
  '& > span': {
    display: 'inline-flex',
    alignItems: 'center',
    gap: theme.maker.space.xs,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
}));

function addressOf(picture: CourseBadges['items'][number]['picture']): string | null {
  const address = badgePictureAddress(picture);
  return address && forLms(address, pageLms());
}

async function lookup(courseId: string, signal: AbortSignal): Promise<CourseBadges | null> {
  const course = CourseParams.safeParse({ courseId });
  if (!course.success) {
    return null;
  }
  const path = `/learner-api/me/courses/${course.data.courseId}/badges`;
  const reply = await fetch(forLms(path, pageLms()), {
    signal,
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
  });
  return reply.ok ? (CourseBadges.safeParse(await reply.json()).data ?? null) : null;
}

/**
 * The badges that finishing this course gave. Mount only on completion. One that cannot be read
 * never interrupts a finished course.
 */
export function EarnedBadges({ courseId }: { courseId: string }): JSX.Element | null {
  const [found, setFound] = useState<{ of: string; badges: CourseBadges | null } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void lookup(courseId, controller.signal)
      .catch(() => null)
      .then((badges) => {
        if (!controller.signal.aborted) {
          setFound({ of: courseId, badges });
        }
      });
    return () => controller.abort();
  }, [courseId]);
  const badges = found?.of === courseId ? found.badges : null;
  return badges && badges.items.length > 0 ? (
    <Line data-certificate>
      {badges.items.map(({ id, name, shape, picture }) => (
        <span key={id}>
          <BadgePicture
            {...{ shape, colors: badges.colors }}
            picture={addressOf(picture)}
            size={24}
          />
          Badge: {name}
        </span>
      ))}
    </Line>
  ) : null;
}
