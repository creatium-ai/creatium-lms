export interface AnswerOrder {
  /** Call it as a question is sent. What it gives says whether the answer is still news. */
  ask(): () => boolean;
}

/** Tells answers apart by when they were asked for, so an older one never replaces a newer one. */
export function answerOrder(): AnswerOrder {
  let asked = 0;
  let taken = 0;
  return {
    ask() {
      asked += 1;
      const mine = asked;
      return () => {
        if (mine < taken) {
          return false;
        }
        taken = mine;
        return true;
      };
    },
  };
}
