/** What a poll asks. `withNames` is what learners were told, and stays once somebody answered. */
export interface PollJson {
  question: string;
  options: { id: string; text: string }[];
  many: boolean;
  showResults: 'after_answer' | 'never';
  withNames: boolean;
}
