/** The page's picture is drawn for a desk this wide, and grows with a wider one. */
const GROUND_SIZE = 'max(100%, 1440px) auto';

/** The same light paper over the texture in the shell, full-screen views and phone footer. */
export function paperGround(page: string, picture: string): string {
  const veil = `color-mix(in srgb, ${page} 90%, transparent)`;
  return `linear-gradient(${veil}, ${veil}), ${page} ${picture} center top / ${GROUND_SIZE}`;
}
