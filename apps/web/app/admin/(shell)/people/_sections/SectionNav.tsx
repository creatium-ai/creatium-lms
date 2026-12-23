import type { JSX } from 'react';
import { LinkTabs } from '../../../_ui/LinkTabs';
import { PEOPLE_TITLE } from '../_copy/people';

const SECTIONS = [
  { key: 'people', label: PEOPLE_TITLE, path: '/admin/people' },
  { key: 'groups', label: 'Groups', path: '/admin/people/groups' },
] as const;

export interface SectionNavProps {
  current: 'people' | 'groups';
  /** False for a person who sees only the people of their teams: groups are closed to them. */
  everyone?: boolean;
}

/** The two halves of the Members page. Nothing for a person who has only one of them. */
export function SectionNav({ current, everyone = true }: SectionNavProps): JSX.Element | null {
  return everyone ? (
    <LinkTabs label="Members and groups" tabs={SECTIONS} current={current} />
  ) : null;
}
