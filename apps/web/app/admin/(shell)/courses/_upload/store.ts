/** What a page draws, kept outside React. */
export class Store<T extends object> {
  #state: T;
  #listeners = new Set<() => void>();

  constructor(
    first: T,
    /** The page is there, or is gone. */
    private readonly onWatched: (isWatched: boolean) => void,
  ) {
    this.#state = first;
  }

  readonly state = (): T => this.#state;

  protected set(change: Partial<T>): void {
    this.#state = { ...this.#state, ...change };
    this.#listeners.forEach((listener) => listener());
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    this.onWatched(true);
    return () => {
      this.#listeners.delete(listener);
      if (this.#listeners.size === 0) {
        this.onWatched(false);
      }
    };
  };
}
