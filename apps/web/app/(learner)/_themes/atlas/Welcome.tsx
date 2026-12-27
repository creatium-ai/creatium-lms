'use client';

import Image from 'next/image';
import type { JSX } from 'react';
import { ShellLink } from '../../../admin/_ui/parts';
import type { Coach } from '../../_home/model';
import { useCoach } from '../_shared/CoachTalk';
import { EmptyPlaces, useAdminAction, useWelcome } from '../paper/NoCourses';
import { Shape, TalkButton } from '../paper/parts';
import ui from '../paper/ui.module.css';
import daylight from './daylight.webp';
import { Page } from './welcome-styles';

interface Props {
  coach?: Coach | null;
  loading?: boolean;
}

function introduction(canAdd = false): JSX.Element {
  return (
    <>
      You don’t have any courses yet.
      {canAdd ? (
        <>
          <br />
          Add one to see your dashboard.
        </>
      ) : null}
    </>
  );
}

/** Keep the real words under the placeholders so a long first name wraps the same way. */
export function Welcome({ coach, loading = false }: Props): JSX.Element {
  const title = useWelcome();
  const admin = useAdminAction();
  const connected = useCoach();
  const talk = coach === undefined ? connected : coach;
  const message = introduction(admin?.add);
  return (
    <Page data-shows-picture>
      <header>
        <div inert={loading}>
          <h2>{loading ? <Shape isText>{title}</Shape> : title}</h2>
          <p>{loading ? <Shape isText>{message}</Shape> : message}</p>
          {admin ? (
            <ShellLink href={admin.href} className={ui.button}>
              {admin.label}
            </ShellLink>
          ) : null}
          {talk?.href ? <TalkButton coach={talk} className={ui.button} /> : null}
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
