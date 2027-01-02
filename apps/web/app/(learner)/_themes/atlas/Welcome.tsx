'use client';

import Image from 'next/image';
import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import { CAN_JOIN, SEE_COURSES } from '../../_courses/no-courses';
import type { Coach } from '../../_home/model';
import { MY_COURSES_PATH } from '../../_ui/routes';
import { useCoach } from '../_shared/CoachTalk';
import { HaveCode } from '../_shared/JoinCode';
import { EmptyPlaces, useAdminAction, useWelcome } from '../paper/NoCourses';
import { Shape, TalkButton } from '../paper/parts';
import ui from '../paper/ui.module.css';
import daylight from './daylight.webp';
import { Page } from './welcome-styles';

interface Props {
  coach?: Coach | null;
  loading?: boolean;
  /** There are courses they can join. */
  hasOffers?: boolean;
}

function hint(canAdd = false, hasOffers = false): string {
  if (hasOffers) {
    return `\n${CAN_JOIN}`;
  }
  return canAdd ? '\nAssign yourself a course to see it here.' : '';
}

/** What they can do first. */
function Actions({ talk, hasOffers }: { talk: Coach | null; hasOffers?: boolean }): JSX.Element {
  const admin = useAdminAction();
  return (
    <>
      {hasOffers ? (
        <ShellLink href={MY_COURSES_PATH} className={ui.button}>
          {SEE_COURSES}
        </ShellLink>
      ) : null}
      {admin ? (
        <ShellLink href={admin.href} className={ui.button}>
          {admin.label}
        </ShellLink>
      ) : null}
      {talk?.href ? <TalkButton coach={talk} className={ui.button} /> : null}
      <HaveCode className={ui.button} />
    </>
  );
}

/** Keep the real words under the placeholders so a long first name wraps the same way. */
export function Welcome({ coach, loading = false, hasOffers }: Props): JSX.Element {
  const title = useWelcome();
  const admin = useAdminAction();
  const connected = useCoach();
  const talk = coach === undefined ? connected : coach;
  const message = `You don’t have any courses yet.${hint(admin?.add, hasOffers)}`;
  return (
    <Page data-shows-picture data-no-courses>
      <header>
        <div inert={loading}>
          <h2>{loading ? <Shape isText>{title}</Shape> : title}</h2>
          <p>{loading ? <Shape isText>{message}</Shape> : message}</p>
          <Actions talk={talk} hasOffers={hasOffers} />
        </div>
        <figure aria-hidden="true">
          {loading ? (
            <Shape isCover />
          ) : (
            <Image data-shared-cover src={daylight} alt="" fill unoptimized loading="eager" />
          )}
        </figure>
      </header>
      <EmptyPlaces />
    </Page>
  );
}
