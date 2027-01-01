import { BrandLook, MyBadge } from '@open-lms/contracts';
import { z } from 'zod';

/** What the page of a finished course asks this site for: the badges it gave, and their colors. */
export const CourseBadges = z.object({
  items: z.array(MyBadge.pick({ id: true, name: true, shape: true, picture: true })),
  colors: BrandLook,
});
export type CourseBadges = z.infer<typeof CourseBadges>;
