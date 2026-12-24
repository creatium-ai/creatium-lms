interface WithVideo {
  video?: { uploaded: boolean; resumeAtSeconds: number };
}

/**
 * The learner has moved on since the server said where the video would carry on, and an answer
 * about an attempt does not say where to. So nothing is said of it until the course is read again.
 */
export const movedOn = <Lesson extends WithVideo>(lesson: Lesson): Lesson =>
  lesson.video === undefined
    ? lesson
    : { ...lesson, video: { ...lesson.video, resumeAtSeconds: 0 } };
