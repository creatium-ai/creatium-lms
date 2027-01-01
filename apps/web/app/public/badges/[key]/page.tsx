import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { JSX } from 'react';
import { readPublicBadge } from '../../../_api/public-badge';
import { PublicBadgeCard, WordsCard } from '../../../_badges/PublicBadgeCard';
import { publicPictureAddress } from '../../../_badges/picture-address';
import { NOT_FOUND, UNAVAILABLE } from '../../../_badges/public-page';

export const dynamic = 'force-dynamic';

interface PageProps {
  params: Promise<{ key: string }>;
}

const isMissing = ({ status }: { status: number }): boolean => status === 404;

/** Search engines are told not to list it, here and in the headers of next.config. */
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const badge = await readPublicBadge((await params).key);
  const robots = { index: false, follow: false, noarchive: true };
  if (badge.ok) {
    return { title: badge.data.name, robots };
  }
  return { title: (isMissing(badge.failure) ? NOT_FOUND : UNAVAILABLE).title, robots };
}

/** The public page of a badge, for anyone who has its address. The person who has it turned it on. */
export default async function PublicBadgePage({ params }: PageProps): Promise<JSX.Element> {
  const { key } = await params;
  const badge = await readPublicBadge(key);
  if (badge.ok) {
    const { logo, picture } = badge.data;
    const address = logo && `/learner-api/public-badges/${key}/logo?v=${logo.version}`;
    return (
      <PublicBadgeCard
        badge={badge.data}
        logo={address}
        picture={publicPictureAddress(key, picture)}
      />
    );
  }
  return isMissing(badge.failure) ? notFound() : <WordsCard {...UNAVAILABLE} />;
}
