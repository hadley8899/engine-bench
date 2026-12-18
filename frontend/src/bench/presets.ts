/**
 * Presets based on real engines. Each is an approximation calibrated to
 * published figures (a full torque curve where one was found), not a
 * replica; docs/PRESETS.md records its sources, inferred values and
 * deviations.
 */
import {
  combustionDefaults,
  ENGINE_SCHEMA_VERSION,
  exhaustDefaults,
  flatMaps,
  fuelSystemDefaults,
  inductionDefaults,
  roadEngine,
  stockParts,
  tunedExhaustDefaults,
} from '../sim/schema'
import type { EngineDefinition, Management, TwoStroke } from '../sim/schema'
import { camsFromEvents } from '../sim/cams'

export type RealEngine = {
  label: string
  description: string
  /** Published figures shown with the preset. */
  rated: string
  engine: EngineDefinition
}

const axx: EngineDefinition = {
  ...roadEngine,
  intakeControl: 'tumble',
  dualMass: true,
  splitInjection: true,
  twinCatalysts: true,
  name: 'VW 2.0 TFSI (AXX) • Golf GTI Mk5',
  // Sourced (VW SSP 337): 1,984 cc, 82.5 × 92.8 mm, 10.5:1, direct
  // injection, RON 98. Rod length from replacement-part listings.
  bore: 0.0825,
  stroke: 0.0928,
  rodLength: 0.144,
  compression: 10.5,
  // Effective overlap-TDC room, including the production piston reliefs.
  valveRelief: 0.0049,
  // Inferred: valve areas, intake closing, runners, burn and inertia.
  intakeArea: 0.00072,
  exhaustArea: 0.00062,
  intakeClose: 585,
  intakeRunnerLength: 0.3,
  ignitionAdvance: 14,
  burnDuration: 50,
  lambda: 1,
  inertia: 0.2,
  revLimit: 6800,
  limiterCut: 'fuel',
  mechanicalLimit: 7200,
  // K03-sized turbo; 0.9 bar is the documented peak boost. MED 9.1's
  // torque-based electronic throttle meters charge to the published curve.
  thermalModel: 'oilJets',
  induction: {
    ...inductionDefaults.turbo,
    compressorMap: 'legacy',
    turbineMap: 'legacy',
    compressorDiameter: 0.046,
    turbineArea: 0.00022,
    shaftInertia: 0.000018,
    maxShaftRpm: 230000,
    boostTarget: 90000,
    intercooler: { effectiveness: 0.55, pressureDrop: 12000 },
  },
  fuelSystem: fuelSystemDefaults.direct,
  combustion: { ...combustionDefaults, fuel: 'ron98' },
  management: null,
  fuelSupply: { injectorFlow: 450, maxDuty: 0.85, pumpFlow: 130 },
  exhaust: {
    ...tunedExhaustDefaults,
    headerLength: 0.3,
    silencer: 'absorptive',
    tailpipeLength: 2.4,
  },
  parts: stockParts,
}
// The ECU enriches at full boost, as production engines do to protect the
// turbine and pistons; elsewhere it holds λ 1.
const axxMaps = flatMaps(axx)
// The published plateau starts at 1,800 RPM, so keep that corner explicit
// rather than interpolating it between the generic 1,500/2,000 RPM columns.
const axxPlateau = axxMaps.rpm.findIndex((rpm) => rpm > 1800)
axxMaps.rpm.splice(axxPlateau, 0, 1800)
for (const table of [axxMaps.ignition, axxMaps.lambda, axxMaps.boost])
  for (const row of table) row.splice(axxPlateau, 0, row[axxPlateau - 1])
axxMaps.torque = axxMaps.throttle.map((pedal) =>
  axxMaps.rpm.map(
    (rpm) =>
      pedal *
      byRpm(
        [
          [1000, 170],
          [1500, 239],
          [1800, 280],
          [4700, 280],
          [5500, 254],
          [6500, 218],
        ],
        rpm,
      ),
  ),
)
axxMaps.lambda = axxMaps.load.map((load) =>
  axxMaps.rpm.map((rpm) =>
    load >= 150000 && rpm >= 3500 ? (rpm >= 5000 ? 0.88 : 0.93) : 1,
  ),
)

/** Piecewise-linear value at an RPM, held flat beyond the ends. */
function byRpm(points: [number, number][], rpm: number) {
  if (rpm <= points[0][0]) return points[0][1]
  for (let i = 1; i < points.length; i++)
    if (rpm <= points[i][0])
      return (
        points[i - 1][1] +
        ((points[i][1] - points[i - 1][1]) * (rpm - points[i - 1][0])) /
          (points[i][0] - points[i - 1][0])
      )
  return points[points.length - 1][1]
}
/**
 * Maps shaped by RPM at full load: boost (full from half throttle, scaled
 * below), spark advance above 80 kPa manifold pressure, and λ above 90 kPa.
 * Everything else keeps the build's single values.
 */
function shapedMaps(
  e: EngineDefinition,
  shape: {
    boost?: [number, number][]
    ignition?: [number, number][]
    lambda?: [number, number][]
  },
): Management {
  const m = flatMaps(e)
  const { boost, ignition, lambda } = shape
  if (boost)
    m.boost = m.throttle.map((t) =>
      m.rpm.map((r) => Math.round(byRpm(boost, r) * Math.min(1, t * 2))),
    )
  if (ignition)
    m.ignition = m.load.map((l, i) =>
      m.rpm.map((r, j) =>
        l >= 80000 ? Math.round(byRpm(ignition, r) * 2) / 2 : m.ignition[i][j],
      ),
    )
  if (lambda)
    m.lambda = m.load.map((l, i) =>
      m.rpm.map((r, j) =>
        l >= 90000 ? Math.round(byRpm(lambda, r) * 100) / 100 : m.lambda[i][j],
      ),
    )
  return m
}

/**
 * Cam profiles reproducing the build's calibrated events, plus an intake
 * phaser whose map follows an RPM curve (the same at every load). The
 * exhaust cam is fixed.
 */
function phased(
  e: EngineDefinition,
  maps: Management,
  range: number,
  intake: [number, number][],
): EngineDefinition {
  const cams = {
    ...camsFromEvents(e),
    phasers: { intakeRange: range, exhaustRange: 0, rate: 200 },
  }
  return {
    ...e,
    camSwitch: null,
    cams,
    management: {
      ...maps,
      intakeCam: maps.load.map(() =>
        maps.rpm.map((r) => Math.round(byRpm(intake, r))),
      ),
      exhaustCam: maps.load.map(() => maps.rpm.map(() => 0)),
    },
  }
}

// Honda K20A (Civic Type R FD2, 2007): Honda's archived catalogue.
const k20a: EngineDefinition = {
  ...roadEngine,
  name: 'Honda K20A • Civic Type R FD2',
  bore: 0.086,
  stroke: 0.086,
  rodLength: 0.139,
  compression: 11.7,
  valveRelief: 0.004,
  // Low cam; VTEC's high cam takes over at 5,200 RPM.
  intakeArea: 0.0007,
  exhaustArea: 0.00068,
  intakeClose: 575,
  intakeRunnerLength: 0.36,
  ignitionAdvance: 24,
  burnDuration: 46,
  lambda: 1,
  inertia: 0.15,
  revLimit: 8600,
  limiterCut: 'fuel',
  mechanicalLimit: 9000,
  induction: { kind: 'none' },
  fuelSystem: fuelSystemDefaults.port,
  combustion: { ...combustionDefaults, fuel: 'ron100' },
  management: null,
  fuelSupply: { injectorFlow: 360, maxDuty: 0.85, pumpFlow: 130 },
  exhaust: {
    ...tunedExhaustDefaults,
    headerLength: 0.45,
    collector: '4-2-1',
    silencer: 'absorptive',
  },
  parts: stockParts,
  camSwitch: {
    rpm: 5200,
    intakeArea: 0.0012,
    exhaustArea: 0.0008,
    intakeClose: 615,
  },
}
// Mitsubishi 4G63T (Lancer Evolution VIII GSR, 2003).
const evo: EngineDefinition = {
  ...roadEngine,
  name: 'Mitsubishi 4G63T • Lancer Evolution VIII',
  bore: 0.085,
  stroke: 0.088,
  rodLength: 0.15,
  compression: 8.8,
  valveRelief: 0.0056,
  intakeArea: 0.00078,
  exhaustArea: 0.00068,
  intakeClose: 590,
  intakeRunnerLength: 0.3,
  ignitionAdvance: 14,
  burnDuration: 50,
  lambda: 1,
  inertia: 0.2,
  revLimit: 7200,
  limiterCut: 'fuel',
  mechanicalLimit: 7600,
  // TD05HR-sized turbo; boost tapers with RPM through the boost map.
  thermalModel: 'oilJets',
  induction: {
    ...inductionDefaults.turbo,
    compressorMap: 'legacy',
    turbineMap: 'legacy',
    compressorDiameter: 0.056,
    turbineArea: 0.00033,
    shaftInertia: 0.00003,
    maxShaftRpm: 200000,
    boostTarget: 120000,
    intercooler: { effectiveness: 0.7, pressureDrop: 8000 },
  },
  fuelSystem: fuelSystemDefaults.port,
  combustion: { ...combustionDefaults, fuel: 'ron100' },
  management: null,
  fuelSupply: { injectorFlow: 560, maxDuty: 0.85, pumpFlow: 190 },
  exhaust: { ...tunedExhaustDefaults, headerLength: 0.3, silencer: 'absorptive' },
  parts: stockParts,
}
// Nissan SR20DET (Silvia S15 Spec-R, 1999).
const sr20: EngineDefinition = {
  ...roadEngine,
  name: 'Nissan SR20DET • Silvia S15 Spec-R',
  bore: 0.086,
  stroke: 0.086,
  rodLength: 0.1363,
  compression: 8.5,
  valveRelief: 0.0054,
  intakeArea: 0.00075,
  exhaustArea: 0.00065,
  intakeClose: 590,
  intakeRunnerLength: 0.28,
  ignitionAdvance: 15,
  burnDuration: 50,
  lambda: 1,
  inertia: 0.2,
  revLimit: 7500,
  limiterCut: 'fuel',
  mechanicalLimit: 8000,
  // T28 ball-bearing-sized turbo.
  thermalModel: 'oilJets',
  induction: {
    ...inductionDefaults.turbo,
    compressorMap: 'legacy',
    turbineMap: 'legacy',
    compressorDiameter: 0.054,
    turbineArea: 0.0006,
    shaftInertia: 0.00002,
    maxShaftRpm: 210000,
    boostTarget: 60000,
    intercooler: { effectiveness: 0.65, pressureDrop: 8000 },
  },
  fuelSystem: fuelSystemDefaults.port,
  combustion: { ...combustionDefaults, fuel: 'ron100' },
  management: null,
  fuelSupply: { injectorFlow: 480, maxDuty: 0.85, pumpFlow: 160 },
  exhaust: { ...tunedExhaustDefaults, headerLength: 0.3, silencer: 'absorptive' },
  parts: stockParts,
}
// Toyota 4A-GE 16-valve (Corolla Levin/Sprinter Trueno AE86, 1983).
const ae86: EngineDefinition = {
  ...roadEngine,
  intakeControl: 'tvis',
  name: 'Toyota 4A-GE • AE86',
  bore: 0.081,
  stroke: 0.077,
  rodLength: 0.1055,
  compression: 9.4,
  valveRelief: 0.0039,
  intakeArea: 0.0006,
  exhaustArea: 0.0006,
  intakeClose: 585,
  intakeRunnerLength: 0.3,
  ignitionAdvance: 20,
  burnDuration: 48,
  lambda: 1,
  inertia: 0.14,
  revLimit: 7600,
  limiterCut: 'fuel',
  mechanicalLimit: 8000,
  induction: { kind: 'none' },
  fuelSystem: fuelSystemDefaults.port,
  combustion: { ...combustionDefaults, fuel: 'ron100' },
  management: null,
  fuelSupply: { injectorFlow: 190, maxDuty: 0.85, pumpFlow: 90 },
  exhaust: { ...tunedExhaustDefaults, headerLength: 0.5, collector: '4-2-1' },
  parts: stockParts,
}

/**
 * Yamaha RD350LC (1980–1982): sourced bore × stroke, capacity, trapped
 * compression and rated power (docs/PRESETS.md); ports, reeds, carburettors,
 * crank phase and the expansion chambers are inferred or calibrated.
 */
const rd350: EngineDefinition = {
  ...roadEngine,
  name: 'Yamaha RD350LC (4L0)',
  cycle: 'two-stroke',
  layout: 'inline-2',
  cylinders: 2,
  firingOrder: [1, 2],
  bore: 0.064,
  stroke: 0.054,
  rodLength: 0.11,
  // 6.2:1 is Yamaha's trapped ratio, from exhaust closing at 87° BBDC.
  compression: 10.7,
  intakeRunnerLength: 0.2,
  ignitionAdvance: 18,
  burnDuration: 48,
  lambda: 0.9,
  inertia: 0.012,
  revLimit: 9500,
  limiterCut: 'spark',
  mechanicalLimit: 10500,
  starterTorque: 50,
  induction: { kind: 'none' },
  fuelSystem: { kind: 'carburettor', chokeDiameter: 0.028, chokes: 2, acceleratorPump: false },
  combustion: {
    burnRate: 'predictive',
    fuel: 'ron95',
    knockControl: false,
    calibration: 'current',
  },
  management: null,
  fuelSupply: null,
  exhaust: { ...exhaustDefaults, tailpipeAir: true, catalyst: false, silencer: 'absorptive', tailpipeLength: 0.35 },
  parts: stockParts,
  cams: null,
  camSwitch: null,
  twoStroke: {
    exhaustPort: { height: 0.0289, width: 0.06, bridge: true, auxiliaryWidth: 0 },
    transfers: { count: 5, height: 0.0415, width: 0.085 },
    intake: { kind: 'reed', area: 0.0016, stiffness: 500 },
    crankcaseCompression: 1.35,
    pipe: {
      kind: 'chamber',
      header: { length: 0.18, diameter: 0.044 },
      diffuser: [
        { length: 0.2, diameter: 0.07 },
        { length: 0.23, diameter: 0.11 },
      ],
      belly: { length: 0.135 },
      baffle: [{ length: 0.25, diameter: 0.026 }],
      stinger: { length: 0.22, diameter: 0.024 },
    },
    powerValve: null,
    crankPhase: 180,
    chargingModel: 'legacy',
  },
}

// 6.7:1 is Yamaha's trapped ratio; the full-stroke ratio follows from the
// inferred exhaust port. Specification and inferred values: docs/PRESETS.md.
const dtExhaust = 0.0285
const dt125: EngineDefinition = {
  ...rd350,
  name: 'Yamaha DT125R',
  layout: 'single',
  cylinders: 1,
  firingOrder: [1],
  bore: 0.056,
  stroke: 0.0507,
  rodLength: 0.1,
  compression: 1 + (5.7 * 0.0507) / dtExhaust,
  intakeRunnerLength: 0.18,
  ignitionAdvance: 16,
  burnDuration: 48,
  lambda: 0.9,
  inertia: 0.006,
  revLimit: 9000,
  limiterCut: 'spark',
  mechanicalLimit: 10000,
  starterTorque: 25,
  fuelSystem: { kind: 'carburettor', chokeDiameter: 0.028, chokes: 1, acceleratorPump: false },
  exhaust: { ...exhaustDefaults, tailpipeAir: true, catalyst: false, silencer: 'absorptive', tailpipeLength: 0.3 },
  twoStroke: {
    exhaustPort: { height: dtExhaust, width: 0.041, bridge: false, auxiliaryWidth: 0 },
    transfers: { count: 5, height: 0.0395, width: 0.07 },
    intake: { kind: 'reed', area: 0.0011, stiffness: 500 },
    crankcaseCompression: 1.35,
    pipe: {
      kind: 'chamber',
      header: { length: 0.26, diameter: 0.034 },
      diffuser: [
        { length: 0.22, diameter: 0.055 },
        { length: 0.24, diameter: 0.09 },
      ],
      belly: { length: 0.17 },
      baffle: [{ length: 0.24, diameter: 0.022 }],
      stinger: { length: 0.22, diameter: 0.02 },
    },
    powerValve: { rpm: 6500, drop: 0.003 },
    crankPhase: 180,
    chargingModel: 'legacy',
  },
}

// Racing two-strokes use the opt-in tuned charging path and are calibrated to
// their documented comparison points. Shapes, speeds and hardware provenance
// remain recorded in docs/PRESETS.md.
const racing = (
  name: string,
  bore: number,
  stroke: number,
  trapped: number,
  exhaust: number,
  rest: Partial<EngineDefinition> & { twoStroke: TwoStroke },
): EngineDefinition => ({
  ...dt125,
  name,
  bore,
  stroke,
  // The quoted ratio is the trapped one; the full-stroke ratio follows.
  compression: 1 + ((trapped - 1) * stroke) / exhaust,
  ignitionAdvance: 16,
  burnDuration: 45,
  lambda: 0.88,
  combustion: {
    burnRate: 'predictive',
    fuel: 'ron98',
    knockControl: false,
    calibration: 'current',
  },
  exhaust: { ...exhaustDefaults, tailpipeAir: true, catalyst: false, silencer: 'absorptive', tailpipeLength: 0.3 },
  ...rest,
})
const yz125: EngineDefinition = racing('Yamaha YZ125', 0.054, 0.0545, 8.6, 0.0265, {
  rodLength: 0.11,
  inertia: 0.005,
  revLimit: 12500,
  mechanicalLimit: 13500,
  starterTorque: 35,
  intakeRunnerLength: 0.18,
  fuelSystem: { kind: 'carburettor', chokeDiameter: 0.038, chokes: 1, acceleratorPump: false },
  twoStroke: {
    exhaustPort: { height: 0.0265, width: 0.056, bridge: true, auxiliaryWidth: 0.02 },
    transfers: { count: 5, height: 0.0395, width: 0.085 },
    intake: { kind: 'reed', area: 0.0024, stiffness: 550 },
    crankcaseCompression: 1.5,
    pipe: {
      kind: 'chamber',
      header: { length: 0.12, diameter: 0.04 },
      diffuser: [
        { length: 0.13, diameter: 0.058 },
        { length: 0.14, diameter: 0.085 },
        { length: 0.11, diameter: 0.11 },
      ],
      belly: { length: 0.13 },
      baffle: [{ length: 0.19, diameter: 0.024 }],
      stinger: { length: 0.2, diameter: 0.021 },
    },
    powerValve: { rpm: 8500, drop: 0.004 },
    crankPhase: 180,
    chargingModel: 'tuned',
  },
})
const yz250: EngineDefinition = racing('Yamaha YZ250', 0.0664, 0.072, 8.9, 0.0375, {
  rodLength: 0.13,
  inertia: 0.011,
  revLimit: 9000,
  mechanicalLimit: 10000,
  starterTorque: 60,
  intakeRunnerLength: 0.2,
  fuelSystem: { kind: 'carburettor', chokeDiameter: 0.038, chokes: 1, acceleratorPump: false },
  twoStroke: {
    exhaustPort: { height: 0.0375, width: 0.069, bridge: true, auxiliaryWidth: 0.02 },
    transfers: { count: 5, height: 0.053, width: 0.095 },
    intake: { kind: 'reed', area: 0.0028, stiffness: 500 },
    crankcaseCompression: 1.65,
    pipe: {
      kind: 'chamber',
      header: { length: 0.17, diameter: 0.048 },
      diffuser: [
        { length: 0.17, diameter: 0.07 },
        { length: 0.19, diameter: 0.105 },
        { length: 0.14, diameter: 0.13 },
      ],
      belly: { length: 0.16 },
      baffle: [
        { length: 0.16, diameter: 0.06 },
        { length: 0.2, diameter: 0.028 },
      ],
      stinger: { length: 0.24, diameter: 0.026 },
    },
    powerValve: { rpm: 6000, drop: 0.005 },
    crankPhase: 180,
    chargingModel: 'tuned',
  },
})
const rs125: EngineDefinition = racing('Aprilia RS125 (Rotax)', 0.054, 0.0545, 8, 0.028, {
  rodLength: 0.11,
  inertia: 0.005,
  revLimit: 11800,
  mechanicalLimit: 13000,
  starterTorque: 35,
  intakeRunnerLength: 0.18,
  fuelSystem: { kind: 'carburettor', chokeDiameter: 0.034, chokes: 1, acceleratorPump: false },
  twoStroke: {
    exhaustPort: { height: 0.028, width: 0.055, bridge: true, auxiliaryWidth: 0.012 },
    transfers: { count: 5, height: 0.0398, width: 0.076 },
    intake: { kind: 'reed', area: 0.0016, stiffness: 600 },
    crankcaseCompression: 1.4,
    pipe: {
      kind: 'chamber',
      header: { length: 0.13, diameter: 0.04 },
      diffuser: [
        { length: 0.14, diameter: 0.058 },
        { length: 0.15, diameter: 0.085 },
        { length: 0.11, diameter: 0.11 },
      ],
      belly: { length: 0.13 },
      baffle: [{ length: 0.2, diameter: 0.024 }],
      stinger: { length: 0.2, diameter: 0.021 },
    },
    powerValve: { rpm: 8000, drop: 0.004 },
    crankPhase: 180,
    chargingModel: 'tuned',
  },
})

// Stage 11 layouts. These use the same bounded zero-dimensional model as the
// inline-fours. Published facts and every inferred/calibrated input are
// recorded in docs/PRESETS.md.
const twoJzBase: EngineDefinition = {
  ...axx,
  intakeControl: 'fixed',
  splitInjection: false,
  twinCatalysts: false,
  dualMass: false,
  name: 'Toyota 2JZ-GTE • Supra RZ',
  schemaVersion: ENGINE_SCHEMA_VERSION,
  layout: 'inline-6',
  cylinders: 6,
  firingOrder: [1, 5, 3, 6, 2, 4],
  bore: 0.086,
  stroke: 0.086,
  rodLength: 0.142,
  compression: 8.5,
  valveRelief: 0.0057,
  intakeArea: 0.00072,
  exhaustArea: 0.00062,
  inertia: 0.3,
  revLimit: 6800,
  mechanicalLimit: 7200,
  thermalModel: 'oilJets',
  induction: {
    ...inductionDefaults.turbo,
    compressorMap: 'legacy',
    turbineMap: 'legacy',
    compressorDiameter: 0.065,
    turbineArea: 0.00052,
    shaftInertia: 0.000045,
    boostTarget: 62000,
    maxShaftRpm: 190000,
    intercooler: { effectiveness: 0.62, pressureDrop: 9000 },
  },
  fuelSupply: { injectorFlow: 440, maxDuty: 0.85, pumpFlow: 190 },
  combustion: { ...combustionDefaults, fuel: 'ron100' },
}
const twoJz: EngineDefinition = {
  ...twoJzBase,
  management: shapedMaps(twoJzBase, {
    boost: [[3600, 62000], [5600, 45000], [7000, 40000]],
    lambda: [[3000, 0.94], [5000, 0.88]],
  }),
}

const rb26Base: EngineDefinition = {
  ...twoJz,
  name: 'Nissan RB26DETT • Skyline GT-R R34',
  bore: 0.086,
  stroke: 0.0737,
  rodLength: 0.1215,
  compression: 8.5,
  valveRelief: 0.0049,
  inertia: 0.26,
  revLimit: 8000,
  mechanicalLimit: 8400,
  thermalModel: 'oilJets',
  induction: {
    ...inductionDefaults.turbo,
    compressorMap: 'legacy',
    turbineMap: 'legacy',
    compressorDiameter: 0.06,
    turbineArea: 0.00048,
    shaftInertia: 0.00004,
    boostTarget: 70000,
    maxShaftRpm: 195000,
    intercooler: { effectiveness: 0.62, pressureDrop: 9000 },
  },
}
const rb26: EngineDefinition = {
  ...rb26Base,
  management: shapedMaps(rb26Base, {
    boost: [[4400, 70000], [6800, 45000], [8000, 40000]],
    lambda: [[4000, 0.94], [6000, 0.88]],
  }),
}

const ej20Base: EngineDefinition = {
  ...evo,
  name: 'Subaru EJ20 • Impreza WRX STI',
  schemaVersion: ENGINE_SCHEMA_VERSION,
  layout: 'boxer-4',
  cylinders: 4,
  firingOrder: [1, 3, 2, 4],
  bore: 0.092,
  stroke: 0.075,
  rodLength: 0.13,
  compression: 8,
  valveRelief: 0.0054,
  inertia: 0.18,
  revLimit: 7600,
  mechanicalLimit: 8000,
  thermalModel: 'oilJets',
  induction: {
    ...inductionDefaults.turbo,
    compressorMap: 'legacy',
    turbineMap: 'legacy',
    compressorDiameter: 0.052,
    turbineArea: 0.0003,
    shaftInertia: 0.000025,
    boostTarget: 105000,
    maxShaftRpm: 205000,
    blowOff: true,
    intercooler: { effectiveness: 0.68, pressureDrop: 9000 },
  },
  fuelSupply: { injectorFlow: 560, maxDuty: 0.85, pumpFlow: 180 },
}
const ej20: EngineDefinition = {
  ...ej20Base,
  management: shapedMaps(ej20Base, {
    boost: [[3000, 125000], [4000, 125000], [6400, 105000]],
    lambda: [[3500, 0.94], [5000, 0.86]],
  }),
}

const ls3: EngineDefinition = {
  ...roadEngine,
  name: 'GM LS3 6.2 V8 • Corvette',
  schemaVersion: ENGINE_SCHEMA_VERSION,
  layout: 'v-8',
  cylinders: 8,
  firingOrder: [1, 8, 4, 3, 6, 5, 7, 2],
  bore: 0.10325,
  stroke: 0.092,
  rodLength: 0.1547,
  compression: 10.7,
  valveRelief: 0.0047,
  intakeArea: 0.001,
  exhaustArea: 0.00085,
  intakeClose: 600,
  intakeRunnerLength: 0.32,
  ignitionAdvance: 20,
  burnDuration: 52,
  lambda: 0.9,
  inertia: 0.42,
  revLimit: 6600,
  mechanicalLimit: 7000,
  starterTorque: 160,
  induction: { kind: 'none' },
  fuelSystem: fuelSystemDefaults.port,
  combustion: { ...combustionDefaults, fuel: 'ron98' },
  management: null,
  fuelSupply: { injectorFlow: 420, maxDuty: 0.85, pumpFlow: 220 },
  exhaust: { ...tunedExhaustDefaults, headerLength: 0.48, silencer: 'absorptive' },
  parts: stockParts,
}

function vTwin250(
  name: string,
  bore: number,
  stroke: number,
  compression: number,
  carb: number,
): EngineDefinition {
  const scale = Math.sqrt((bore * bore * stroke) / (rs125.bore ** 2 * rs125.stroke))
  return {
    ...rs125,
    name,
    schemaVersion: ENGINE_SCHEMA_VERSION,
    layout: 'v-2',
    cylinders: 2,
    firingOrder: [1, 2],
    bore,
    stroke,
    rodLength: 0.11,
    compression,
    inertia: 0.009,
    revLimit: 13000,
    mechanicalLimit: 14000,
    starterTorque: 50,
    fuelSystem: { kind: 'carburettor', chokeDiameter: carb, chokes: 2, acceleratorPump: false },
    twoStroke: {
      ...rs125.twoStroke!,
      exhaustPort: { ...rs125.twoStroke!.exhaustPort, height: stroke * 0.51, width: bore * 1.02 },
      transfers: { ...rs125.twoStroke!.transfers, height: stroke * 0.73, width: bore * 1.45 },
      intake: { kind: 'reed', area: 0.0017 * scale, stiffness: 600 },
      crankcaseCompression: 1.42,
      crankPhase: 90,
    },
  }
}

const apriliaRs250Base = vTwin250('Aprilia RS250', 0.056, 0.0506, 12, 0.034)
const apriliaPipe = apriliaRs250Base.twoStroke!.pipe
const apriliaRs250: EngineDefinition = {
  ...apriliaRs250Base,
  twoStroke: {
    ...apriliaRs250Base.twoStroke!,
    exhaustPort: { ...apriliaRs250Base.twoStroke!.exhaustPort, auxiliaryWidth: 0.03 },
    pipe: apriliaPipe.kind === 'chamber' ? {
      ...apriliaPipe,
      header: { ...apriliaPipe.header, length: apriliaPipe.header.length * 1.05 },
      diffuser: apriliaPipe.diffuser.map((c) => ({ ...c, length: c.length * 1.05 })),
      belly: { ...apriliaPipe.belly, length: apriliaPipe.belly.length * 1.05 },
      baffle: apriliaPipe.baffle.map((c) => ({ ...c, length: c.length * 1.05 })),
    } : apriliaPipe,
  },
}
const hondaRs250rBase = vTwin250('Honda RS250R', 0.054, 0.0545, 12, 0.038)
const hondaPipe = hondaRs250rBase.twoStroke!.pipe
const hondaRs250r: EngineDefinition = {
  ...hondaRs250rBase,
  burnDuration: 40,
  twoStroke: {
    ...hondaRs250rBase.twoStroke!,
    exhaustPort: { height: 0.027, width: 0.055, bridge: true, auxiliaryWidth: 0.031 },
    transfers: { count: 5, height: 0.04, width: 0.086 },
    intake: { kind: 'reed', area: 0.003, stiffness: 550 },
    crankcaseCompression: 1.85,
    pipe: hondaPipe.kind === 'chamber' ? {
      ...hondaPipe,
      header: { ...hondaPipe.header, length: hondaPipe.header.length * 0.924 },
      diffuser: hondaPipe.diffuser.map((c) => ({ ...c, length: c.length * 0.924 })),
      belly: { ...hondaPipe.belly, length: hondaPipe.belly.length * 0.924 },
      baffle: hondaPipe.baffle.map((c) => ({ ...c, length: c.length * 0.924 })),
      stinger: { ...hondaPipe.stinger, length: hondaPipe.stinger.length * 0.88 },
    } : hondaPipe,
  },
}

export const realEngines: RealEngine[] = [
  {
    label: 'VW Golf GTI Mk5 2.0 TFSI',
    description:
      'The 2005 Golf GTI’s EA113 2.0 TFSI (AXX): turbocharged direct injection on RON 98, with a K03-sized turbo that runs out of breath above 4,700 RPM. Push the boost and see what the cast pistons take.',
    rated: '147 kW at 5,700 RPM · 280 Nm at 1,800–4,700 RPM (VW)',
    // 42° of intake phasing (SSP 337); the RPM curve is calibrated after
    // the performance-motion lift-area change.
    engine: phased(axx, axxMaps, 42, [
      [1000, -20],
      [1500, 3],
      [2000, -8],
      [2500, 0],
      [6000, 0],
      [6500, -20],
    ]),
  },
  {
    label: 'Honda Civic Type R FD2 K20A',
    description:
      'Honda’s high-compression K20A: 225 PS without a turbo, an 8,400 RPM redline and VTEC switching to a high-lift cam at 5,200 RPM. Watch the torque dip, then come back hard.',
    rated: '165 kW at 8,000 RPM · 215 Nm at 6,100 RPM (Honda)',
    // i-VTEC: VTEC's high-lift profile plus 50° of continuous intake
    // phasing, mildly retarded at low speed and around the changeover.
    engine: phased(
      k20a,
      shapedMaps(k20a, {
        ignition: [
          [1500, 12],
          [3000, 20],
          [4000, 24],
        ],
        lambda: [
          [4000, 0.92],
          [6000, 0.88],
        ],
      }),
      50,
      [
        [1500, -27],
        [2500, -10],
        [3500, 0],
        [4000, -5],
        [4500, -25],
        [5000, -10],
        [5500, 0],
        [6000, 5],
        [7000, 5],
        [8000, -15],
      ],
    ),
  },
  {
    label: 'Mitsubishi Evo VIII 4G63T',
    description:
      'The iron-block 4G63T from the Lancer Evolution VIII: a TD05HR-sized turbo at about 1.2 bar, tapering with RPM, and a big mid-range. The tuners’ favourite.',
    rated: '206 kW at 6,500 RPM · 392 Nm at 3,500 RPM',
    engine: {
      ...evo,
      management: shapedMaps(evo, {
        boost: [
          [2000, 60000],
          [2500, 80000],
          [3000, 118000],
          [3500, 116000],
          [4000, 113000],
          [5000, 105000],
          [6500, 97000],
        ],
        lambda: [
          [3000, 1],
          [4000, 0.88],
          [6000, 0.84],
        ],
      }),
    },
  },
  {
    label: 'Nissan Silvia S15 SR20DET',
    description:
      'The S15 Silvia Spec-R’s SR20DET: a ball-bearing T28-sized turbo and a broad, flat torque curve from 4,000 RPM. A drifting icon.',
    rated: '184 kW at 6,400 RPM · 275 Nm at 4,800 RPM (Nissan)',
    // HKS S15 NVCS guidance, represented on the 500 rpm grid.
    engine: phased(
      sr20,
      shapedMaps(sr20, {
        boost: [
          [1500, 10000],
          [2000, 20000],
          [2500, 34000],
          [3000, 42000],
          [4800, 51000],
          [5500, 55000],
          [6000, 64000],
          [6500, 77000],
        ],
        lambda: [
          [4000, 0.92],
          [6000, 0.86],
        ],
      }),
      20,
      [
        [1000, 0],
        [1050, 20],
        [5700, 20],
        [5750, 0],
      ],
    ),
  },
  {
    label: 'Toyota AE86 4A-GE',
    description:
      'The AE86’s 16-valve 4A-GE: 1.6 litres, no turbo, a light short stroke and a 7,600 RPM redline. Small numbers, big reputation.',
    rated: '88 kW at 6,600 RPM · 149 Nm at 5,200 RPM (Toyota, JDM net)',
    engine: ae86,
  },
  {
    label: 'Toyota Supra 2JZ-GTE',
    description:
      'The Japanese-market A80 Supra RZ’s 3.0-litre twin-turbo inline-six, represented by one equivalent turbo because this model has no sequential-twin-turbo system.',
    rated: '206 kW at 5,600 RPM · 431 Nm at 3,600 RPM (Toyota)',
    engine: twoJz,
  },
  {
    label: 'Nissan Skyline GT-R RB26DETT',
    description:
      'The R34 GT-R’s 2.6-litre twin-turbo inline-six. Its pair of turbos are represented by one equivalent turbo and the preset is an estimate, not a replica.',
    rated: '206 kW at 6,800 RPM · 392 Nm at 4,400 RPM (Nissan)',
    engine: rb26,
  },
  {
    label: 'Subaru Impreza WRX STI EJ20',
    description:
      'Subaru’s short-stroke 2.0-litre turbo boxer-four with AVCS-era specifications and the uneven-bank exhaust character of its firing order.',
    rated: '206 kW at 6,400 RPM · 373 Nm at 4,000 RPM (Subaru)',
    engine: ej20,
  },
  {
    label: 'GM LS3 6.2 V8',
    description:
      'The naturally aspirated 6.2-litre LS3 small-block: a cross-plane V8 with broad torque. Header grouping remains a sound-only approximation.',
    rated: '317 kW (430 hp) · 575 Nm (GM Performance Parts)',
    engine: ls3,
  },
  {
    label: 'Yamaha RD350LC',
    description:
      'The 1980 RD350LC “Elsie”: a liquid-cooled 347 cc two-stroke twin on a 180° crank with reed valves and an expansion chamber per cylinder. Nothing much below 7,000 RPM, then it comes on the pipe.',
    rated: '35 kW (47 hp) at 8,500 RPM (Yamaha, claimed)',
    engine: rd350,
  },
  {
    label: 'Aprilia RS250',
    description:
      'Aprilia’s road-going 249 cc 90° V-twin with reed induction, exhaust valves and twin 34 mm carburettors, calibrated with the tuned charging model.',
    rated: '249 cc · 56 × 50.6 mm · 90° V-twin (Aprilia workshop manual)',
    engine: apriliaRs250,
  },
  {
    label: 'Honda RS250R',
    description:
      'Honda’s 250 GP production racer: a 90° two-stroke V-twin. Port and pipe dimensions are calibrated estimates fitted to the period comparison figure.',
    rated: '249 cc · 54 × 54.5 mm · about 63 kW in period race trim',
    engine: hondaRs250r,
  },
  {
    label: 'Yamaha DT125R',
    description:
      'The DT125R trail bike: a liquid-cooled 124 cc reed-valve single with a power valve, in the learner-legal tune most were sold in. Soft and tractable low down, with a modest step when the pipe comes in.',
    rated: '10.3 kW (14 hp) at 7,000 RPM · 14.2 Nm at 7,000 RPM (Yamaha, restricted)',
    engine: dt125,
  },
  {
    label: 'Yamaha YZ125',
    description:
      'Yamaha’s 125 motocross racer: a reed-valve single with YPVS and a 38 mm carburettor that lives above 10,000 RPM and revs to 12,500, calibrated to the published dyno points.',
    rated: '26.7 kW (35.8 hp) at 11,670 RPM · 22.3 Nm at 10,940 RPM (Dirt Bike magazine dyno)',
    engine: yz125,
  },
  {
    label: 'Yamaha YZ250',
    description:
      'The 249 cc YZ250 motocross single (66.4 × 72 mm since 1999), with YPVS and a reed valve. Big midrange, a 9,000 RPM redline, calibrated to the published comparison points.',
    rated: '35 kW (47 hp) at 8,800 RPM · 41.5 Nm at 7,500 RPM (published figures)',
    engine: yz250,
  },
  {
    label: 'Aprilia RS125',
    description:
      'The Rotax-engined RS125 road racer replica: a 124.8 cc single with a reed valve and power valve, in the unrestricted tune of Aprilia’s technical sheet.',
    rated: '21.0 kW (28.2 bhp), 19.0 Nm (Aprilia claim; speeds not published)',
    engine: rs125,
  },
]
