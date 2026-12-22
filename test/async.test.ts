import { expect, test } from "bun:test";
import { runLimited } from "../src/lib/async";

test("runs every item without exceeding the limit", async () => {
  let running = 0;
  let peak = 0;
  const done: number[] = [];
  await runLimited([1, 2, 3, 4, 5, 6, 7], 3, async (item) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 2));
    running -= 1;
    done.push(item);
  });
  expect(peak).toBe(3);
  expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
});
