/** A file that is uploaded to be assigned on its own. */
export type FileKind = 'package' | 'video';

export const NEW_FILE_COPY = {
  library: 'Library',
  next: 'Next: choose the file',
  cancel: 'Cancel',
  back: 'Back to the library',
  refused: 'This could not be added as it is. Check the name, then try again.',
  package: {
    title: 'Uploaded package',
    lead: 'It is assigned to people on its own for now. A course can also hold a package as one of its lessons.',
  },
  video: {
    title: 'Uploaded video',
    lead: 'It is assigned to people on its own for now. A course can hold a video by its link.',
  },
} as const;
