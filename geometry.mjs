export const textures = ['Arcs', 'Dot', 'Solid'];
export const formats = { Landscape: [1600, 1200], Square: [1400, 1400], Portrait: [1200, 1600] };

export function randomStream(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let bits = Math.imul(value ^ (value >>> 15), value | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

export const cubeRanges = {
  cubes: ['Cube count', 1, 64, ''],
  spacing: ['Spacing', 0, 90, '%'],
  angle: ['Rotation', 0, 359, '°'],
  faceGrid: ['Columns per face', 1, 3, ''],
  faceSpan: ['Maximum tile span', 1, 3, ''],
};

// Pick unique positions in the same four-by-four-by-four lattice as the sketch.
// The first N positions stay fixed when the user increases the cube count.
export function lattice(seed, sphere = false) {
  const random = randomStream(seed);
  const n = sphere ? 5 : 4;
  const order = [];
  for (let i = 0; i < n ** 3; i++) {
    const center = [i % n, Math.floor(i / n) % n, Math.floor(i / (n * n))];
    if (!sphere || Math.hypot(...center.map((c) => c - 2)) <= 2.5) order.push(center);
  }
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order.map((center, id) => ({
    id,
    center,
    specialAxis: Math.floor(random() * 3),
    style: random() < 0.5 ? 'Dot' : 'Solid',
    faces: Array.from({ length: 3 }, () => ({
      turn: Math.floor(random() * 4),
      tint: random(),
      color: random(),
    })),
  }));
}

export function project([x, y, z], yaw) {
  const side = x * Math.sin(yaw) + z * Math.cos(yaw);
  return [
    x * Math.cos(yaw) - z * Math.sin(yaw),
    side / Math.sqrt(3) - y * Math.sqrt(2 / 3),
    side * Math.sqrt(2 / 3) + y / Math.sqrt(3),
  ];
}

export function texture(type, ink, base, turn) {
  let mark = '';
  if (type === 'Arcs') {
    // A corner of concentric circles, matching the original clipped face texture.
    mark =
      '<g transform="rotate(' +
      turn * 90 +
      ' .5 .5)" fill="none" stroke="' +
      ink +
      '" stroke-width=".14">' +
      [0.16, 0.45, 0.74, 1.03, 1.32].map((r) => '<circle cx="0" cy="0" r="' + r + '"/>').join('') +
      '</g>';
  } else if (type === 'Dot') {
    mark = '<circle cx=".5" cy=".5" r=".145" fill="' + ink + '"/>';
  }
  return '<rect width="1" height="1" fill="' + base + '"/>' + mark;
}
