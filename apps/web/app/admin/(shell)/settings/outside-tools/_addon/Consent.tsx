'use client';

import type { AddonAccess, AddonRead } from '@open-lms/contracts';
import { Checkbox, Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { Said, Stack } from '../../sign-in/_screen/styles';
import { EVENT_LABELS, NEEDS_KEY } from '../../webhooks/_copy';
import { ALLOWED, PRIVACY, ROSTER } from '../_copy/form';
import * as S from '../_screen/styles';
import { asksNothing, withEvent, withField } from './access';
import { ASK, askTitle, madeBy, toldAt } from './copy';
import { WhatChanges } from './WhatChanges';

type Addon = Extract<AddonRead, { kind: 'addon' }>;
export interface ConsentProps {
  addon: Addon;
  allow: AddonAccess;
  onAllow: (allow: AddonAccess) => void;
}

function Fields({ addon, allow, onAllow }: ConsentProps): JSX.Element {
  return (
    <>
      {ALLOWED.filter(({ field }) => addon.asks.fields.includes(field)).map(
        ({ field, label, description }) => (
          <Checkbox
            key={field}
            label={label}
            description={description}
            checked={allow.fields.includes(field)}
            onChange={(isOn) => onAllow(withField(allow, field, isOn))}
          />
        ),
      )}
    </>
  );
}

/** Email addresses are a second choice, and only for an add-on that asks for them. */
function People({ addon, allow, onAllow }: ConsentProps): JSX.Element | null {
  const { roster } = allow;
  if (addon.asks.roster === 'off') {
    return null;
  }
  return (
    <>
      <Checkbox
        label={ROSTER.label}
        description={ROSTER.description}
        checked={roster !== 'off'}
        onChange={(isOn) => onAllow({ ...allow, roster: isOn ? 'names' : 'off' })}
      />
      {addon.asks.roster === 'emails' && roster !== 'off' ? (
        <Checkbox
          label={ROSTER.emails}
          description={ROSTER.emailsDescription}
          checked={roster === 'emails'}
          onChange={(isOn) => onAllow({ ...allow, roster: isOn ? 'emails' : 'names' })}
        />
      ) : null}
    </>
  );
}

function Events({ addon, allow, onAllow }: ConsentProps): JSX.Element | null {
  const { events } = addon.asks;
  if (events.length === 0) {
    return null;
  }
  if (addon.needsKey) {
    return <Notice>{NEEDS_KEY}</Notice>;
  }
  return (
    <S.Privacy>
      <S.Legend>{ASK.events}</S.Legend>
      {events.map((event) => (
        <Checkbox
          key={event}
          label={EVENT_LABELS[event]}
          checked={allow.events.includes(event)}
          onChange={(isOn) => onAllow(withEvent(allow, event, isOn))}
        />
      ))}
      {addon.toldAt ? <S.Soft>{toldAt(addon.toldAt)}</S.Soft> : null}
      <S.Soft>{ASK.eventsHint}</S.Soft>
    </S.Privacy>
  );
}

/** What the add-on wants beyond its lessons: a tick for each. Only what it has already is ticked. */
function Wishes(props: ConsentProps): JSX.Element {
  const { asks, nothingShared } = props.addon;
  if (asksNothing(asks)) {
    return <S.Soft>{ASK.nothing}</S.Soft>;
  }
  if (nothingShared) {
    return <Notice>{ASK.nothingShared}</Notice>;
  }
  return (
    <>
      <S.Privacy>
        <S.Legend>{ASK.group}</S.Legend>
        <Fields {...props} />
        <People {...props} />
      </S.Privacy>
      <Events {...props} />
      <S.Soft>{PRIVACY.later}</S.Soft>
    </>
  );
}

/** What its maker wants sent back, which says nothing about anybody here. */
function Extras({ custom }: Pick<Addon, 'custom'>): JSX.Element | null {
  return custom ? (
    <S.Closed>
      <summary>{ASK.extras}</summary>
      <S.Soft>{ASK.extrasHint}</S.Soft>
      <dl>
        {Object.entries(custom).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </S.Closed>
  ) : null;
}

/** The one page that says who makes the add-on, what it gets, and what it asks for. */
export function Consent(props: ConsentProps): JSX.Element {
  const { addon } = props;
  // The way to choose a file, which was used, is gone.
  const start = useRef<HTMLDivElement>(null);
  useEffect(() => start.current?.focus(), []);
  return (
    <Said ref={start} tabIndex={-1} role="group" aria-label={askTitle(addon)}>
      <Stack>
        {addon.icon ? <img src={addon.icon} alt="" width={32} height={32} /> : null}
        <S.Soft>{madeBy(addon)}</S.Soft>
        {addon.description ? <S.Soft>{addon.description}</S.Soft> : null}
        {addon.update ? <WhatChanges update={addon.update} asks={addon.asks} /> : null}
        <S.Soft>{ASK.always}</S.Soft>
        <Wishes {...props} />
        <Extras custom={addon.custom} />
      </Stack>
    </Said>
  );
}
