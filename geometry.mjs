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

const gridSize = 4;
const round = (n) => Number(n.toFixed(4));
const unitFaces = [
  [
    [0, 0, 0],
    [0, 0, 1],
    [0, 1, 0],
  ],
  [
    [0, 0, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
  ],
];

// Pick unique positions in the same four-by-four-by-four lattice as the sketch.
// The first N positions stay fixed when the user increases the cube count.
export function lattice(seed) {
  const random = randomStream(seed);
  const order = Array.from({ length: gridSize ** 3 }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order.map((cell, id) => ({
    id,
    center: [cell % 4, Math.floor(cell / 4) % 4, Math.floor(cell / 16)],
    specialAxis: Math.floor(random() * 3),
    style: random() < 0.5 ? 'Dot' : 'Solid',
    faces: unitFaces.map(() => ({
      turn: Math.floor(random() * 4),
      tint: random(),
      color: random(),
    })),
  }));
}

function project([x, y, z], yaw) {
  const side = x * Math.sin(yaw) + z * Math.cos(yaw);
  return [
    x * Math.cos(yaw) - z * Math.sin(yaw),
    side / Math.sqrt(3) - y * Math.sqrt(2 / 3),
    side * Math.sqrt(2 / 3) + y / Math.sqrt(3),
  ];
}

function texture(type, ink, base, turn) {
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

export function renderPrint(settings, colors) {
  const [width, height] = formats[settings.format];
  const yaw = (settings.angle * Math.PI) / 180;
  const normals = [Math.sin(yaw), 1, Math.cos(yaw)];
  const cubes = lattice(settings.seed).slice(0, settings.cubes);
  const pitch = 1 + settings.spacing / 100;
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  const faces = [];
  cubes.sort((a, b) => project(a.center, yaw)[2] - project(b.center, yaw)[2]);
  for (const cube of cubes) {
    for (let axis = 0; axis < 3; axis++) {
      if (Math.abs(normals[axis]) < 1e-8) continue;
      const face = cube.faces[axis];
      const [origin, u, v] = unitFaces[axis];
      const p = origin.map((n, i) => cube.center[i] * pitch + n - 0.5);
      if (normals[axis] > 0) p[axis]++;
      const a = project(p, yaw),
        du = project(u, yaw),
        dv = project(v, yaw);
      for (const [s, t] of [
        [0, 0],
        [0, 1],
        [1, 0],
        [1, 1],
      ]) {
        const x = a[0] + s * du[0] + t * dv[0],
          y = a[1] + s * du[1] + t * dv[1];
        bounds[0] = Math.min(bounds[0], x);
        bounds[2] = Math.max(bounds[2], x);
        bounds[1] = Math.min(bounds[1], y);
        bounds[3] = Math.max(bounds[3], y);
      }
      const specialFace =
        normals[axis] >= 0 ? cube.style : cube.style === 'Solid' ? 'Dot' : 'Solid';
      let type = axis === cube.specialAxis ? specialFace : 'Arcs';
      if (!settings.textures.includes(type))
        type = settings.textures[(cube.id + axis) % settings.textures.length];
      const tint = face.tint < settings.coverage / 100;
      const accent = colors[Math.floor(face.color * colors.length)];
      const base =
        type === 'Solid' ? (tint ? accent : settings.ink) : tint ? accent : settings.paper;
      const transform = [du[0], du[1], dv[0], dv[1], a[0], a[1]].map(round).join(' ');
      faces.push(
        '<g transform="matrix(' +
          transform +
          ')"><g clip-path="url(#tile)">' +
          texture(type, settings.ink, base, face.turn) +
          '</g><rect width="1" height="1" fill="none" stroke="' +
          settings.ink +
          '" stroke-width=".012" stroke-linejoin="round"/></g>',
      );
    }
  }
  const [left, top, right, bottom] = bounds;
  const scale = Math.min((width * 0.84) / (right - left), (height * 0.84) / (bottom - top));
  const tx = (width - scale * (left + right)) / 2,
    ty = (height - scale * (top + bottom)) / 2;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '" viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '" role="img" aria-label="Box Matrix composition, seed ' +
    settings.seed +
    '"><defs><clipPath id="tile"><rect width="1" height="1"/></clipPath></defs><rect width="100%" height="100%" fill="' +
    settings.paper +
    '"/><g transform="translate(' +
    round(tx) +
    ' ' +
    round(ty) +
    ') scale(' +
    round(scale) +
    ')">' +
    faces.join('') +
    '</g></svg>'
  );
}
