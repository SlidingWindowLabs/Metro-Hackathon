type Gear = {
  teeth: number;
  outerRadius: number;
  rootRadius: number;
  holeRadius: number;
};

export function gearPath({
  teeth,
  outerRadius,
  rootRadius,
  holeRadius,
}: Gear) {
  const pitch = (2 * Math.PI) / teeth;
  const profile = [
    [-0.33, rootRadius],
    [-0.17, outerRadius],
    [0.17, outerRadius],
    [0.33, rootRadius],
  ];
  const teethPath = Array.from({ length: teeth }, (_, i) =>
    profile
      .map(([phase, r], j) => {
        const angle = (i + phase) * pitch;
        return `${i === 0 && j === 0 ? 'M' : 'L'}${(r * Math.cos(angle)).toFixed(2)} ${(r * Math.sin(angle)).toFixed(2)}`;
      })
      .join(''),
  ).join('');
  return `${teethPath}ZM${-holeRadius} 0a${holeRadius} ${holeRadius} 0 1 0 ${2 * holeRadius} 0a${holeRadius} ${holeRadius} 0 1 0 ${-2 * holeRadius} 0Z`;
}

const ray = -56.25;
export const gears = [
  {
    teeth: 32,
    x: 143,
    y: 174,
    phase: 0,
    direction: 1,
    fill: 'var(--color-on-yellow)',
  },
  {
    teeth: 16,
    x: 311,
    y: 174,
    phase: 180 / 16,
    direction: -1,
    fill: 'var(--color-brand)',
  },
  {
    teeth: 12,
    x: 311 + 98 * Math.cos((ray * Math.PI) / 180),
    y: 174 + 98 * Math.sin((ray * Math.PI) / 180),
    phase: ray + 180 - 180 / 12,
    direction: 1,
    fill: 'var(--color-signal-yellow)',
  },
].map((g) => ({
  ...g,
  pitch: g.teeth * 3.5,
  r: g.teeth * 3.5 - 10,
  path: gearPath({
    teeth: g.teeth,
    outerRadius: g.teeth * 3.5 + 8,
    rootRadius: g.teeth * 3.5 - 10,
    holeRadius: g.teeth * 1.35,
  }),
}));
