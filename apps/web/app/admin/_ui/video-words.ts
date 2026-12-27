/** What was done to an uploaded video, said before the name of what it is for. */
export const VIDEO_DID: Readonly<Record<string, string>> = {
  'video_upload.started': 'started to upload',
  'video_upload.cancelled': 'canceled the upload of',
  'video_upload.refused': 'could not upload',
  'video_captions.added': 'added captions to',
  'video_captions.replaced': 'replaced the captions of',
  'video_captions.removed': 'removed captions from',
  'course.video_attached': 'added a video file to',
  'course.video_detached': 'removed the video file from',
};
