// Training starts from the prepaid hangar approach. The engine fills in the rest from the catalog.
window.KEX_TRAINING_START = {
  schema: 1,
  revision: 0,
  label: 'Kex Shipyard Training',
  day: window.KEX_TRAINING_RULES.START_DAY,
  market: 'sin_exchange',
  treasury: window.KEX_TRAINING_RULES.START_TREASURY_GP,
  rawChunks: window.KEX_TRAINING_RULES.START_RAW_CHUNKS,
  refinedDisks: 0,
  kits: 0,
  inventory: {},
  patterns: [],
  crew: ['Party fund', 'Jose', 'Jefferson', 'Alistair'],
  hulls: {
    kex: { charge: window.KEX_TRAINING_RULES.START_KEX_PU, mode: 'active', strain: 0 },
    shuttle: { charge: 40, mode: 'docked', strain: 1, found: false, leyAccess: false },
  },
  // Metal, kits and repair drones are already in place at the hangar approach.
  projects: {
    k_hangar: {
      paid: { gp: window.KEX_TRAINING_RULES.HANGAR_PREPAID.gp, kits: window.KEX_TRAINING_RULES.HANGAR_PREPAID.kits, pu: 0 },
      parts: [window.KEX_TRAINING_RULES.HANGAR_PREPAID.repairDrones], partItem: ['repair_drone'], partFab: [0],
    },
  },
  log: [
    { day: window.KEX_TRAINING_RULES.START_DAY, who: 'Kubix', text: 'Hull integrity holding. Main propulsion does not answer. I paused work on the hangar approach to save power. The materials are in place.', kind: 'info' },
  ],
};
