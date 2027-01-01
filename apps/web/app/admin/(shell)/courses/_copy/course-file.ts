export const FROM_FILE = 'From a file';

/** Taking a course out as a file. */
export const DOWNLOAD_COPY = {
  action: 'Download course',
  title: (course: string): string => `Download “${course}”?`,
  body: 'You get one zip file, to keep or to make the course again here or on another LMS.',
  points: [
    'In it: the details, pictures, modules, pages, packages and uploaded video of this course.',
    'Not in it: learners, their progress and due dates, and lessons that open an outside tool.',
    'Addresses are in it as they were typed. If a link has a key or a password in it, so has the file.',
    'It can be up to 512 MB. If the course is larger, there is no file.',
  ],
  confirm: 'Download',
  started: 'Your browser saves the file. A large course can take a few minutes.',
} as const;

const TOO_LARGE =
  'This course is too large for one file. It may be over 512 MB, or have too many files, too much text or too many details in its packages. Nothing was downloaded.';
const NOT_DOWNLOADED: Readonly<Record<string, string>> = {
  payload_too_large: TOO_LARGE,
  too_many_requests:
    'Two of your downloads are still running. Wait until one is done, then try again.',
  forbidden: 'You can no longer download courses. Your roles may have changed.',
  content_unavailable:
    'The files of this course cannot be reached, because uploads are not set up on this LMS any more.',
};
const FAILED = 'The course could not be downloaded. Try again in a moment.';

/** Why there is no file, for the code the page came back with. */
export const notDownloaded = (code: string): string =>
  Object.hasOwn(NOT_DOWNLOADED, code) ? (NOT_DOWNLOADED[code] ?? FAILED) : FAILED;

/** Making a course from such a file. */
export const FILE_TITLE = 'Course from a file';
export const FILE_COPY = {
  title: FILE_TITLE,
  lead: 'Choose a downloaded course file. You see what is in it before a draft is made. If you reloaded or returned after an upload, check Courses first to avoid a duplicate.',
  label: 'Course file',
  hint: 'A zip of up to 512 MB.',
  notZip: (fileName: string): string =>
    `${fileName} is not a zip. Choose the file that was downloaded from a course.`,
  unclear: (fileName: string): string => `It is not clear whether ${fileName} was added`,
  looking: {
    title: 'Checking the file',
    body: 'Everything is sent. The LMS now looks at what is in it. No course is made yet.',
  },
  stopLooking: {
    title: 'Leave before the check is done?',
    message: 'No course is made. You can choose the file again later.',
  },
  readyTitle: 'The file is good',
  /** What is written between lessons. */
  text: (words: string) => `${words} (text)`,
  ready: 'Nothing is made yet. The file is sent once more when you make the draft.',
  uploadsLater:
    'This zip was packed again, so its videos and documents are only looked at when you make the draft. One that cannot be used stops the draft then.',
  inside: 'What is in it',
  make: 'Make a draft',
  another: 'Choose another file',
  next: 'Ready for another file.',
  nothingInside: 'Nothing in this course comes along.',
  checking: {
    title: 'Making the course',
    body: 'Everything is sent. The LMS now checks the file and saves what is in it.',
  },
  leaving: {
    sending: {
      title: 'Leave while the file is being sent?',
      message: 'Sending stops when you leave, and no course is made.',
    },
    checking: {
      title: 'Leave before the course is made?',
      message: 'It may still be made, but you will not see whether it was, or why not.',
    },
  },
  doneTitle: 'The course is saved as a draft',
  publishedTitle: 'The course is published',
  review: 'Look it over, then publish it.',
  willToolGo:
    'This course opens an outside tool. Each LMS has tools of its own, so the draft will have no content. Edit it to choose a tool.',
  willToolsGo:
    'These lessons open an outside tool, and will not be in the draft. Each LMS has tools of its own. Add the lessons again with one of yours.',
  toolGone:
    'This course opened an outside tool. Each LMS has tools of its own, so the course has no content yet. Edit it to choose a tool.',
  toolsGone:
    'These lessons open an outside tool, and are not in the course. Each LMS has tools of its own. Add the lessons again with one of yours.',
  roomsGone:
    'These sessions had dates in an online meeting room, and your organization has none. The dates are in the course without it. Give each a place or a link.',
  forEveryone: 'Lessons that were only for some people are open to everyone in this course.',
  toolLesson: ({ module, title }: { module: string | null; title: string }): string =>
    module === null ? title : `${title}, in ${module}`,
} as const;
