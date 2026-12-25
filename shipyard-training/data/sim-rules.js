// Single-player training defaults. Opening balances apply to new games and resets.
window.KEX_TRAINING_RULES = Object.freeze({
  START_DAY: 1,
  START_TREASURY_GP: 216000,
  START_RAW_CHUNKS: 23,
  START_KEX_PU: 147,
  HANGAR_PREPAID: { gp: 450, kits: 6, repairDrones: 2 },
  UNDO_LIMIT: 10,
  // Drone and crew defaults
  START_WORKERS: 3,
  START_DEFENDERS: 1,
  START_RATIONS: 30,
  DRONE_DAILY_PU: 1,
  // Spell power (owner ruling 2026-12-06): every crew member with spell slots can give them to the ship.
  // One slot gives SLOT_PU_PER_LEVEL x its level. Slots per level come from the 2026-09-21 character sheets.
  // Owner ruling 2026-12-06: no daily limit. A caster can give every slot they have.
  SLOT_PU_PER_LEVEL: 1,
  CREW_SLOTS: { captain: [], sergeant: [3], rabbit: [4], mage: [4, 3, 3] },
  BIG_JOB_DAYS: 3,
  BIG_JOB_DRONES: 3,
  SMALL_JOB_DRONES: 1,
  MAX_WORK_PER_DAY: 2,
  BASE_DRONE_CAP: 4,
  HANGAR_DRONE_CAP: 6, // once the hangar is open: room for the two chassis found inside (default, not an owner ruling)
  NETWORK_DRONE_CAP: 8,
  HANGAR_DAYS: 4,
  // Fabrication defaults
  FAB_DAYS: { common: 0.5, uncommon: 1, rare: 2, 'very rare': 3, legendary: 5 },
  BREAKDOWN_TIME_MULTIPLIER: 1.5,
  ARCHIVE_LIMIT: 24,
  UNKNOWN_RARITY: 'rare',
  // Ship parts with no rarity in the catalog use UNKNOWN_RARITY unless named here (owner 2026-12-06).
  PART_RARITY: { food_template: 'common' },
  STOCK_BARS: [2, 2, 3, 4, 4],
  STOCK_COMPONENTS: [1, 2, 3, 4, 6],
  STOCK_REAGENTS: [0, 1, 2, 3, 5],
  STOCK_RESIDUE: [0, 1, 2, 4, 8],
  STOCK_FRAGMENTS: [1, 2, 3, 5, 8],
  FAB_BASE_SLOTS: 1,
  FAB_UPGRADED_SLOTS: 2,
  FAB_UPGRADED_SPEED: 2,
  WORKER_RECIPE: { kits: 1, chassis: 1, pu: 5, rarity: 'common' },
  DEFENDER_RECIPE: { kits: 2, chassis: 1, pu: 10, rarity: 'uncommon' },
  GEAR_LEVEL_RARITY: ['uncommon', 'rare', 'very rare'],
  SANDBOX_ENABLED: true,
  SANDBOX_SKIP_LIMIT: 30,
  // Mission defaults
  FOOT_DAYS: { easy: 2, medium: 3, hard: 5, extreme: 7 },
  MISSION_SITE_DAYS: 1, // Field work within the listed mission duration. Faster travel only changes the remaining days.
  SHUTTLE_FLIGHT_PU_PER_DAY: 20,
  MISSION_ODDS: { easy: 90, medium: 70, hard: 50, extreme: 25 },
  MIN_MISSION_CREW: 1,
  EXTRA_CREW_BONUS: 5,
  MAX_EXTRA_CREW_BONUS: 15,
  MISSING_ROLE_PENALTY: 20,
  ODDS_BOUNDS: [5, 95],
  NEAR_MISS_MARGIN: 15,
  NEAR_REWARD_FRACTION: 0.5,
  INJURY_CHANCE: 0.25,
  INJURY_DAYS: [1, 2],
  GEAR_ODDS_PER_LEVEL: 5,
  MAX_GEAR_ODDS: 30,
  MISSION_GEAR_STATS: ['atk', 'def', 'enh'],
  ATTENTION_MISSIONS: 3,
  ATTENTION_PENALTY: 20,
  ATTENTION_EXEMPT: ['D04', 'D07', 'D11'],
  RATIONS_PER_CREW_DAY: 1, // a foraging run feeds itself, so an empty larder can always be refilled
  // Round trip for Tyndr as a wagon: the ordinary passenger price in the campaign (50 pp) each way. Practice default.
  WAGON_FARE_GP: 1000,
  REGULATOR_YIELDS: { easy: [1, 2], medium: [3, 4], hard: [5, 5], extreme: [6, 6] },
  DEPOT_PARTIALS: { A01: 1, A02: 2, A03: 3, A04: 3 },
  MISSING_PIECE: { label: 'detached armory', item: 'armory_module', project: 'k_armory_recovery' },
  DEPOT_LOT: 6,
  SUPPLY_WEEK: 7,
  CONTRACT_GP: { easy: 300, medium: 900, hard: 2400 },
  SALVAGE_KITS: { easy: 4, medium: 8, hard: 16 },
  ETHER_CHUNKS: { easy: 8, medium: 20, hard: 40, extreme: 80 },
  FIXER_FEE: 0.10,
  // Discovery and attack (owner ruling 2026-12-23 for the events; every number is a default he has not set).
  THREAT: Object.freeze({
    WARN_DAYS: 3,
    GRACE_DAYS: 20, // before the first cloak: nobody has noticed the ship yet
    RISK_NO_CLOAK: 0.5, RISK_CLOAK_DOWN: 2, RISK_FALL: 3, RISK_CAP: 60, // points per night
    FIGHT_BASE: Object.freeze({ salvagers: 35, force: 10, military: -10 }),
    TALK_BASE: Object.freeze({ salvagers: 35, force: -10, military: -5 }),
    FIGHT_CREW: Object.freeze({ captain: 15, rabbit: 10, mage: 10, sergeant: 5 }),
    TALK_CREW: Object.freeze({ sergeant: 20, captain: 10, mage: 10, rabbit: 0 }),
    GEAR_EACH: 2, GEAR_CAP: 20, DEFENDER_EACH: 6, SHIELD: 15, ARMORY: 10, CLOAKED: 10, ALLIES: 10, TALK_FAILED: 10,
    BOUNDS: Object.freeze([5, 95]), GREAT_MARGIN: 25,
    FORCE_DAYS: Object.freeze([7, 10, 14]), MILITARY_DAYS: 14, // lost or angry, driven off, left in peace
    LOOT_KITS: Object.freeze([6, 12]), LOSS_SHARE: 0.25, TRIBUTE_SHARE: 0.25, RISK_AFTER_TRIBUTE: 20, ALLY_KITS: 4,
  }),
  DEALER_BONUS: [10, 20],
  DEALER_WEEKS: 2,
  BULK_DISCOUNT: { easy: 15, medium: 25, hard: 35, extreme: 35 },
});
