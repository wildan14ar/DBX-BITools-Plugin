import { expect, test } from "bun:test";
import { createQueue } from "../src/lib/async";

test("runs every task without exceeding the limit, also after one fails", async () => {
  let running = 0;
  let peak = 0;
  const done: number[] = [];
  const queue = createQueue(3);
  await Promise.all([1, 2, 3, 4, 5, 6, 7].map((item) => queue(async () => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 2));
    running -= 1;
    done.push(item);
    if (item === 2) throw new Error("failed");
  }).catch(() => undefined)));
  expect(peak).toBe(3);
  expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  expect(await queue(async () => "later")).toBe("later");
});
