/** Runs tasks in order with at most `limit` at once. */
export function createQueue(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
  const waiting: Array<() => void> = [];
  let running = 0;
  return async (task) => {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    else running += 1;
    try {
      return await task();
    } finally {
      // Hand the place to the next task, or give it up.
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}
