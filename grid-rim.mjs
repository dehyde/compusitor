// Clockwise perimeter, in parent cell units. Each corner occurs once and
// points at the inside of the turn, using drawMotif's four Arc origins.
export function gridRim(width, height) {
  const tiles = [];
  for (let edge = 0; edge < 4; ++edge) {
    const length = edge % 2 ? height : width;
    const add = (offset, size, corner) => {
      const box = [
        [offset, 0, size, 1],
        [width - 1, offset, 1, size],
        [width - offset - size, height - 1, size, 1],
        [0, height - offset - size, 1, size],
      ][edge];
      const [x, y, w, h] = box;
      tiles.push({ x, y, w, h, edge, corner, turn: [1, 0, 2, 3][edge] });
    };
    add(0, 1, true);
    // A merged rectangular tile may include the width of internal gutters.
    // Keep its four corners square and distribute that remainder along the run.
    const count = Math.round(length - 2);
    const stride = count ? (length - 2) / count : 0;
    for (let i = 0; i < count; ++i) add(1 + i * stride, stride, false);
  }
  return tiles;
}

export const divisions = [3, 5, 7, 9];
export const maxNesting = 3;
