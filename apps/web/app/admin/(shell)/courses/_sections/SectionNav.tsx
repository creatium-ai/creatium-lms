import type { JSX } from 'react';
import { LinkTabs } from '../../../_ui/LinkTabs';

const SECTIONS = [
  { key: 'courses', label: 'Courses', path: '/admin/courses' },
  { key: 'paths', label: 'Learning paths', path: '/admin/courses/paths' },
] as const;

export interface SectionNavProps {
  current: (typeof SECTIONS)[number]['key'];
}

/** The Courses section: the courses and the paths they form. */
export function SectionNav({ current }: SectionNavProps): JSX.Element {
  return <LinkTabs label="Courses and learning paths" tabs={SECTIONS} current={current} />;
}
