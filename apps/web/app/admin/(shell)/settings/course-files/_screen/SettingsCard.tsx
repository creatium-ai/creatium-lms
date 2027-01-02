'use client';

import type { CourseBackupSettings } from '@open-lms/contracts';
import { Button, Notice, SectionCard, Select, ToggleGroup } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { LocalDate } from '../../../../../(learner)/_courses/LocalDate';
import * as C from '../_copy';
import * as S from './styles';
import { useSettings } from './useSettings';

/** Courses without a new file, by name while there are few. */
function NotMade({ count, first }: CourseBackupSettings['notMade']): JSX.Element | null {
  if (count === 0) {
    return null;
  }
  const more = count - first.length;
  return (
    <Notice tone="warning">
      {C.notMadeTitle(count)}
      <S.Reasons>
        {first.map((course) => (
          <li key={course.id}>{C.notMadeLine(course)}</li>
        ))}
        {more > 0 ? <li>{C.moreText(more)}</li> : null}
      </S.Reasons>
    </Notice>
  );
}

/** How this round stands, as it was when the page was opened. */
function Round({ nextAt, waiting, notMade }: CourseBackupSettings): JSX.Element {
  return (
    <>
      {waiting > 0 ? <S.Soft>{C.waitingText(waiting)}</S.Soft> : null}
      {nextAt === null ? null : (
        <S.Soft>
          {C.SETTINGS.next} <LocalDate iso={nextAt} dayFirst />
        </S.Soft>
      )}
      <NotMade {...notMade} />
    </>
  );
}

type Settings = ReturnType<typeof useSettings>;

function KeepField({ draft, isSaving, isFewer, change }: Settings): JSX.Element {
  return (
    <>
      <S.Keep>
        <Select
          label={C.SETTINGS.keep}
          options={C.KEEPS}
          value={String(draft.keep)}
          disabled={isSaving}
          onChange={(value) => change({ keep: Number(value) })}
        />
      </S.Keep>
      <S.Soft>{C.SETTINGS.replaced}</S.Soft>
      {isFewer ? <S.Soft>{C.FEWER}</S.Soft> : null}
    </>
  );
}

function Form(settings: Settings): JSX.Element {
  const { saved, draft, isSaving, isChanged, said, change, save } = settings;
  return (
    <S.Form>
      <ToggleGroup
        aria-label={C.SETTINGS.how}
        options={C.OFTEN}
        value={draft.often}
        onChange={(often) => change({ often: often as C.Often })}
      />
      {draft.often === 'off' ? null : <KeepField {...settings} />}
      <S.Soft>{C.SETTINGS.storage}</S.Soft>
      {isChanged ? (
        <Button onClick={save} loading={isSaving} busyLabel={C.SETTINGS.saving}>
          {C.SETTINGS.save}
        </Button>
      ) : (
        <Round {...saved} />
      )}
      {said ? (
        <Notice tone={said.ok ? 'info' : 'warning'} role={said.ok ? 'status' : 'alert'}>
          {said.text}
        </Notice>
      ) : null}
    </S.Form>
  );
}

/** Whether the LMS makes a file of each course by itself, how often, and how many stay. */
export function SettingsCard({ settings }: { settings: CourseBackupSettings }): JSX.Element {
  const state = useSettings(settings);
  // Without a place for files it can only be turned off.
  const isOffered = settings.available || settings.every !== null;
  return (
    <SectionCard title={C.SETTINGS.title}>
      {settings.available ? null : <Notice>{C.SETTINGS.unavailable}</Notice>}
      {isOffered ? <Form {...state} /> : null}
    </SectionCard>
  );
}
