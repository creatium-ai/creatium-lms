import type { JSX } from 'react';
import type { Brand } from '../../_home/brand';
import { LogoPicture } from './LogoPicture';

/** The open book of the product, in the color of the text beside it. */
function BookMark(): JSX.Element {
  return (
    <svg width="24" height="20" viewBox="2 4 20 16.5" fill="currentColor" aria-hidden="true">
      <path d="M11.2 6.4C9.2 5 6.6 4.4 3.6 4.5C3 4.5 2.5 5 2.5 5.6V16.8C2.5 17.4 3 17.9 3.6 17.9C6.6 17.8 9.2 18.4 11.2 19.8Z" />
      <path d="M12.8 6.4C14.8 5 17.4 4.4 20.4 4.5C21 4.5 21.5 5 21.5 5.6V16.8C21.5 17.4 21 17.9 20.4 17.9C17.4 17.8 14.8 18.4 12.8 19.8Z" />
    </svg>
  );
}

/** The company's logo, else its name, else the book and the product's name. */
export function BrandLogo({ brand }: { brand: Brand }): JSX.Element {
  if (brand.picture !== null) {
    return <LogoPicture src={brand.picture} name={brand.logo} />;
  }
  return (
    <>
      {brand.isDefault ? <BookMark /> : null}
      {brand.logo}
    </>
  );
}
