import { refuse } from './problems.js';

/** What H5P itself lets into a file: pictures, sound, video, documents, and a library's own code. */
const TYPES = new Set(
  (
    'json png jpg jpeg gif bmp tif tiff webp svg eot ttf woff woff2 otf webm mp4 ogg mp3 m4a wav ' +
    'txt pdf rtf doc docx xls xlsx ppt pptx odt ods odp csv diff patch swf md textile vtt webvtt ' +
    'gltf glb js css map'
  ).split(' '),
);

// H5P passes over these too, so nothing in one is ever shown.
const isPassedOver = (name: string): boolean =>
  name.split('/').some((part) => part.startsWith('.') || part.startsWith('_'));

/** A name without an ending, such as LICENSE, is served as bytes and never runs. */
const isKnown = (name: string): boolean => {
  const file = name.slice(name.lastIndexOf('/') + 1);
  const dot = file.lastIndexOf('.');
  return dot === -1 || TYPES.has(file.slice(dot + 1).toLowerCase());
};

/** Refuses a file with something in it that H5P would not have put there, such as a web page. */
export function checkH5pFiles(names: ReadonlySet<string>): void {
  for (const name of names) {
    if (!isPassedOver(name) && !isKnown(name)) {
      refuse('h5p_file_type', 'An H5P file cannot hold a file of this type', name);
    }
  }
}
