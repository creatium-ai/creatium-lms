import 'server-only';
import type { CoursePictureSettings } from '@open-lms/contracts';
import { fetchPictureSettings } from '../../../../../_api/made-pictures';

/** Whether new courses get a picture, or null when it could not be read. */
export async function loadPictures(): Promise<CoursePictureSettings | null> {
  const settings = await fetchPictureSettings();
  return settings.ok ? settings.data : null;
}
