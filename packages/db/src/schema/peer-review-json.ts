/** How learners review an assignment. It stays as it is once work was given out. */
export interface PeerReviewJson {
  /** How many works each person reviews, and how many reviews each work gets. */
  reviews: number;
  questions: { text: string; answer: 'words' | 'points' }[];
}

/** An answer with its question as it was asked, so it reads the same for good. Points: 1 to 5. */
export type PeerAnswerJson =
  { question: string; words: string } | { question: string; points: number };
