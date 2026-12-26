/** What an audit record of an uploaded lesson file or video says was done. */
export const UPLOAD_DID: Readonly<Record<string, string>> = {
  'lesson_file.uploaded': 'uploaded',
  'lesson_file.refused': 'could not upload',
  'video_upload.started': 'started to upload',
  'video_upload.cancelled': 'canceled the upload of',
  'video_upload.refused': 'could not upload',
};
