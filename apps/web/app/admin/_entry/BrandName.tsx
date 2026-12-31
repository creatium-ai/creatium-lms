import type { BrandLook } from '@open-lms/contracts';
import type { JSX } from 'react';
import { BookMark } from '../../_brand/BookMark';

/** The install's own name, and its logo for a light page when it has one. */
export interface EntryBrand {
  name: string;
  picture: string | null;
  icon?: string | null;
  /** An organisation's own colors, once the address says whose sign-in this is. */
  look?: BrandLook | null;
  /** Its own picture for this page. */
  photo?: string | null;
  /** Where Keycloak's pages, the next step, read all this. */
  lookAt?: string;
}

export interface BrandNameProps extends EntryBrand {
  /** How large the book is that stands in for a logo. */
  markSize: number;
}

/** The logo, or the book and the name. The place it goes in puts the space between the two. */
export const BrandName = ({ name, picture, markSize }: BrandNameProps): JSX.Element =>
  picture === null ? (
    <>
      <BookMark size={markSize} />
      <span>{name}</span>
    </>
  ) : (
    <img src={picture} alt={name} />
  );
