const GAP = 14;
const EDGE = 8;

/** Where a box goes beside the pointer: below and to the right if it fits, else on the other side, and never outside the window. */
export function besidePointer(pointer: readonly number[], box: readonly number[], view: readonly number[]): [number, number] {
  const place = (at: number, size: number, room: number) => {
    const after = at + GAP;
    const wanted = after + size + EDGE <= room ? after : at - GAP - size;
    return Math.max(EDGE, Math.min(wanted, room - size - EDGE));
  };
  return [place(pointer[0], box[0], view[0]), place(pointer[1], box[1], view[1])];
}
