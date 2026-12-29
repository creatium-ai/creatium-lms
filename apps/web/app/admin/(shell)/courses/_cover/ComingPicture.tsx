'use client';

import { useRouter } from 'next/navigation';
import type { MadePicture } from '@open-lms/contracts';
import { useMaking } from './useMaking';

const COMING: MadePicture = { available: true, state: 'making', problem: null };

/**
 * Shows the picture of a new course once it is made. Nothing is said while it is on its way, or
 * when none came: the course has its default picture.
 */
export function ComingPicture({ courseId }: { courseId: string }): null {
  const router = useRouter();
  useMaking(courseId, COMING, () => router.refresh());
  return null;
}
