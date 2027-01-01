'use client';

import type { Badge } from '@open-lms/contracts';
import type { JSX } from 'react';
import { SettingsStack } from '../../../../_ui/settings';
import { ChangeNotice } from '../../sign-in/_screen/ChangeNotice';
import * as C from '../_copy';
import type { BadgeFormData } from '../_state/form-data';
import type { PeopleView } from '../_state/people';
import { BadgeForm } from './BadgeForm';
import { BadgePeople } from './BadgePeople';
import { BadgeTop } from './BadgeTop';
import { useBadgeForm } from './useBadgeForm';

export interface BadgeScreenProps extends BadgeFormData {
  /** Null: a new one, which nobody has. */
  badge: Badge | null;
  people: PeopleView | null;
}

/** One badge: what it looks like, what gives it, and who has it. */
export function BadgeScreen({ badge, people, ...data }: BadgeScreenProps): JSX.Element {
  const form = useBadgeForm(badge);
  return (
    <SettingsStack>
      <BadgeTop title={badge?.name ?? C.ADD} fact={badge ? C.goalText(badge) : undefined} />
      <ChangeNotice changes={form.changes} shown={badge} />
      <BadgeForm form={form} {...data} />
      {badge && people ? <BadgePeople badge={badge} view={people} /> : null}
    </SettingsStack>
  );
}
