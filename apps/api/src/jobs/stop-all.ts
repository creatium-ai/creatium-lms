/** Lets a job begin nothing new. What it returns ends with the round that the job is in. */
export type StopJob = () => Promise<void> | void;

/** Tells every job to stop before it waits for any of them. */
export async function stopAll(stops: StopJob[]): Promise<void> {
  await Promise.all(stops.map((stop) => stop()));
}
