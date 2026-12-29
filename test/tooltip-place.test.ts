import { expect, it } from "bun:test";
import { besidePointer } from "../src/lib/tooltip-place";

it("keeps a tooltip beside the pointer and inside the window", () => {
  const view = [1000, 600];
  expect(besidePointer([100, 100], [200, 150], view)).toEqual([114, 114]);
  expect(besidePointer([950, 580], [200, 150], view)).toEqual([736, 416]);
  // Fits neither above nor below.
  expect(besidePointer([100, 300], [200, 400], view)).toEqual([114, 8]);
  expect(besidePointer([100, 300], [200, 900], view)).toEqual([114, 8]);
});
