import type { JSX } from 'react';
import type { Photo } from './picture';
import { Side } from './setup-styles';

/** A photo next to the question. It says nothing the words do not. */
export const SidePhoto = ({ photo, short }: { photo: Photo; short?: boolean }): JSX.Element => (
  <Side data-short={short ? '' : undefined}>
    <img src={photo.src} alt="" style={{ objectPosition: photo.at }} />
  </Side>
);
