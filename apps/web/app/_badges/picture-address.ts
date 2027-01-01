type Version = { version: string } | null | undefined;

// A new version is a new address, so no browser keeps showing the old picture.

/** Where the browser of somebody who is signed in loads the picture of a badge. */
export const badgePictureAddress = (picture: Version): string | null =>
  picture ? `/learner-api/me/badge-pictures/${encodeURIComponent(picture.version)}` : null;

/** The same on the public page with this key. */
export const publicPictureAddress = (key: string, picture: Version): string | null =>
  picture
    ? `/learner-api/public-badges/${encodeURIComponent(key)}/picture?v=${encodeURIComponent(picture.version)}`
    : null;
