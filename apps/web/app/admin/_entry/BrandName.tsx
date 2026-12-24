import type { BrandLook } from '@open-lms/contracts';
import type { JSX } from 'react';

/** The install's own name, and its logo for a light page when it has one. */
export interface EntryBrand {
  name: string;
  picture: string | null;
  /** An organisation's own colors, once the address says whose sign-in this is. */
  look?: BrandLook | null;
  /** A company address shows the name even when the logo has no words. */
  showName?: boolean;
  /** Its own picture for this page. */
  photo?: string | null;
}

export const BrandName = ({ name, picture }: EntryBrand): JSX.Element =>
  picture === null ? <>{name}</> : <img src={picture} alt={name} />;
