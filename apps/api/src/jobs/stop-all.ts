/** Lets a job begin nothing new. What it returns ends with the round that the job is in. */
export type StopJob = () => Promise<void> | void;

/** Tells every job to stop before it waits for any of them. */
export async function stopAll(stops: StopJob[]): Promise<void> {
  // Call each stop now, turning a synchronous throw into a rejection so the rest still run.
  const rounds = stops.map(async (stop) => stop());
  try {
    await Promise.all(rounds);
  } catch (error) {
    await Promise.allSettled(rounds);
    throw error;
  }
}
