import { useId, type JSX, type ReactNode } from 'react';
import { CardTitle, CardWords, Head, PanelCard } from './panel-styles';

interface LinkCardProps {
  title: string;
  words: string;
  /** The way to the page where it is changed. */
  change: ReactNode;
  children?: ReactNode;
}

/** A card of Details for something that has a page of its own: how it is now, and the way there. */
export function LinkCard({ title, words, change, children }: LinkCardProps): JSX.Element {
  const id = useId();
  return (
    <PanelCard role="region" aria-labelledby={id}>
      <Head>
        <CardTitle id={id}>{title}</CardTitle>
        {change}
      </Head>
      <CardWords>{words}</CardWords>
      {children}
    </PanelCard>
  );
}
