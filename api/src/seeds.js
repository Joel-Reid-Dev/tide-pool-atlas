// The six starter worlds. Each matrix and parameter set is hand-tuned so the
// emergent behaviour roughly matches the title/blurb when run through the
// particle-life sim (toroidal world, triangular force falloff with a beta
// short-range repulsion zone). These are seeded once, only into an empty table.

export const SEED_WORLDS = [
  {
    // Near-neutral, weak forces: particles wander and loosely group, never lock.
    title: 'Calm Drift',
    author: 'Atlas',
    state: {
      v: 1,
      K: 3,
      n: 500,
      rMax: 0.10,
      force: 0.4,
      beta: 0.30,
      friction: 0.90,
      dt: 0.02,
      matrix: [
        [0.10, 0.05, -0.05],
        [-0.05, 0.10, 0.05],
        [0.05, -0.05, 0.10],
      ],
    },
  },
  {
    // Strong self-attraction on the diagonal, cross-repulsion off it: each
    // species balls up and the balls push apart, giving soft-walled cells.
    title: 'Membrane Cells',
    author: 'Atlas',
    state: {
      v: 1,
      K: 4,
      n: 800,
      rMax: 0.14,
      force: 1.0,
      beta: 0.45,
      friction: 0.85,
      dt: 0.02,
      matrix: [
        [0.90, -0.40, -0.40, -0.40],
        [-0.40, 0.90, -0.40, -0.40],
        [-0.40, -0.40, 0.90, -0.40],
        [-0.40, -0.40, -0.40, 0.90],
      ],
    },
  },
  {
    // Cyclic asymmetry: each species chases the next and flees the previous,
    // so bands endlessly pursue each other across the pool.
    title: 'Chasing Shoals',
    author: 'Atlas',
    state: {
      v: 1,
      K: 4,
      n: 900,
      rMax: 0.16,
      force: 1.4,
      beta: 0.25,
      friction: 0.88,
      dt: 0.02,
      matrix: [
        [0.10, 0.80, -0.60, 0.00],
        [0.00, 0.10, 0.80, -0.60],
        [-0.60, 0.00, 0.10, 0.80],
        [0.80, -0.60, 0.00, 0.10],
      ],
    },
  },
  {
    // Mild self-attraction plus a rotating cross-attraction ring sends species
    // into slow spiral arms rather than static clumps.
    title: 'Spiral Orbits',
    author: 'Atlas',
    state: {
      v: 1,
      K: 5,
      n: 1000,
      rMax: 0.18,
      force: 1.1,
      beta: 0.20,
      friction: 0.92,
      dt: 0.015,
      matrix: [
        [0.30, 0.50, 0.10, -0.10, -0.30],
        [-0.30, 0.30, 0.50, 0.10, -0.10],
        [-0.10, -0.30, 0.30, 0.50, 0.10],
        [0.10, -0.10, -0.30, 0.30, 0.50],
        [0.50, 0.10, -0.10, -0.30, 0.30],
      ],
    },
  },
  {
    // Strong self-attraction with a wide repulsion zone (high beta): clumps
    // swell until internal pressure fissions them into travelling colonies.
    title: 'Splitting Bloom',
    author: 'Atlas',
    state: {
      v: 1,
      K: 3,
      n: 700,
      rMax: 0.20,
      force: 1.6,
      beta: 0.70,
      friction: 0.80,
      dt: 0.02,
      matrix: [
        [0.95, 0.20, -0.30],
        [0.20, 0.95, -0.30],
        [-0.30, -0.30, 0.95],
      ],
    },
  },
  {
    // High force and a jagged, high-variance matrix: the field never settles.
    title: 'Turbulent Chaos',
    author: 'Atlas',
    state: {
      v: 1,
      K: 6,
      n: 1200,
      rMax: 0.22,
      force: 3.5,
      beta: 0.30,
      friction: 0.70,
      dt: 0.012,
      matrix: [
        [-0.80, 0.90, -0.70, 0.60, -0.95, 0.40],
        [0.85, -0.60, 0.95, -0.90, 0.50, -0.75],
        [-0.50, 0.70, -0.85, 0.95, -0.60, 0.80],
        [0.90, -0.95, 0.55, -0.70, 0.85, -0.60],
        [-0.95, 0.45, -0.80, 0.90, -0.55, 0.95],
        [0.60, -0.85, 0.95, -0.50, 0.80, -0.90],
      ],
    },
  },
];
