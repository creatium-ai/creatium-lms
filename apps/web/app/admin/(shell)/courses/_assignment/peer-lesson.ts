import {
  DEFAULT_REVIEWS_EACH,
  MAX_REVIEW_QUESTIONS,
  MIN_REVIEW_QUESTIONS,
  type PeerReviewContent,
  type ReviewAnswerKind,
} from '@open-lms/contracts';
import { newId } from '../../../../_ui/new-id';
import { oneLine } from '../_modules/draft';
import { ASSIGNMENT_ERRORS as E } from './assignment-copy';

export interface PeerQuestion {
  id: string;
  text: string;
  answer: ReviewAnswerKind;
}

/** How learners review it, as typed. It is kept while a trainer is chosen, and then not sent. */
export interface PeerValues {
  byLearners: boolean;
  reviews: number;
  questions: readonly PeerQuestion[];
}

/** Under each question it is about, by its id. */
export type QuestionErrors = Readonly<Record<string, string>>;

const question = (answer: ReviewAnswerKind): PeerQuestion => ({ id: newId(), text: '', answer });

export const noPeers = (): PeerValues => ({
  byLearners: false,
  reviews: DEFAULT_REVIEWS_EACH,
  questions: [question('words'), question('points')],
});

export const peersOf = (peerReview: PeerReviewContent | undefined): PeerValues =>
  peerReview
    ? {
        byLearners: true,
        reviews: peerReview.reviews,
        questions: peerReview.questions.map((one) => ({ id: newId(), ...one })),
      }
    : noPeers();

export const withQuestion = (questions: readonly PeerQuestion[]): readonly PeerQuestion[] =>
  questions.length < MAX_REVIEW_QUESTIONS ? [...questions, question('words')] : questions;

export const canTakeOut = (questions: readonly PeerQuestion[]): boolean =>
  questions.length > MIN_REVIEW_QUESTIONS;

/** What is sent: nothing where a trainer reviews. */
export const peersSent = ({ byLearners, reviews, questions }: PeerValues) =>
  byLearners
    ? { reviews, questions: questions.map(({ text, answer }) => ({ text: oneLine(text), answer })) }
    : undefined;

export function questionErrors({ byLearners, questions }: PeerValues): QuestionErrors | undefined {
  const before = new Set<string>();
  const errors: Record<string, string> = {};
  for (const { id, text } of byLearners ? questions : []) {
    const asked = oneLine(text).toLowerCase();
    if (asked === '') {
      errors[id] = E.question;
    } else if (before.has(asked)) {
      errors[id] = E.twice;
    }
    before.add(asked);
  }
  return Object.keys(errors).length > 0 ? errors : undefined;
}
