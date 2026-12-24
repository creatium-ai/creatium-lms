import type { JSX } from 'react';

/** The install's own name, and its logo for a light page when it has one. */
export interface EntryBrand {
  name: string;
  picture: string | null;
  /** A company address shows the name even when the logo has no words. */
  showName?: boolean;
}

export const BrandName = ({ name, picture }: EntryBrand): JSX.Element =>
  picture === null ? <>{name}</> : <img src={picture} alt={name} />;
