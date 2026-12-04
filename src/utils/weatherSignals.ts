import type { SpatialWeatherGridPoint } from '../types/radar';

type SignalPoint = Pick<SpatialWeatherGridPoint, 'lightningType' | 'lightningRisk'>;
export type WeatherSignalKind = 'triggered' | 'thunderstorm' | 'showers' | 'unclassified' | 'none';

export const WEATHER_SIGNAL_STYLES = {
  triggered: { colour: '#c084fc', rgb: [192, 132, 252], label: 'Triggered-lightning conditions', shortLabel: 'Triggered conditions', dash: [3, 3] },
  thunderstorm: { colour: '#fb923c', rgb: [251, 146, 60], label: 'Natural thunderstorm signal', shortLabel: 'Thunderstorm', dash: [] },
  showers: { colour: '#38bdf8', rgb: [56, 189, 248], label: 'Convective showers', shortLabel: 'Showers', dash: [1, 5] },
  unclassified: { colour: '#cbd5e1', rgb: [203, 213, 225], label: 'Unclassified weather signal', shortLabel: 'Type unavailable', dash: [2, 2] },
  none: { colour: '#94a3b8', rgb: [148, 163, 184], label: 'No classified signal in this model', shortLabel: 'No model signal', dash: [] },
} as const;

export const OBSERVED_LIGHTNING_COLOUR = '#fde047';

export interface WeatherSignalSample {
  lat: number;
  lon: number;
  kind: WeatherSignalKind;
  opacity: number;
}

const SIGNAL_KINDS: WeatherSignalKind[] = ['triggered', 'thunderstorm', 'showers', 'unclassified', 'none'];
const smoothStep = (low: number, high: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};

/**
 * A soft presentation of sparse categorical samples, not a storm-cell boundary forecast.
 * Fade competing types through transparency instead of mixing their colours. No-signal
 * samples participate, and the outer support fades out rather than drawing a hard edge.
 */
export function sampleWeatherSignal(lat: number, lon: number, samples: WeatherSignalSample[]) {
  const weights = [0, 0, 0, 0, 0];
  const alphas = [0, 0, 0, 0, 0];
  const supportSq = 2.8;
  let total = 0;
  let nearestSq = Infinity;
  for (const sample of samples) {
    const dy = lat - sample.lat;
    const dx = (lon - sample.lon) * 0.56;
    const distanceSq = dy * dy + dx * dx;
    if (distanceSq >= supportSq) continue;
    nearestSq = Math.min(nearestSq, distanceSq);
    const taper = 1 - distanceSq / supportSq;
    const weight = taper * taper / ((distanceSq + 0.2) ** 2);
    const index = SIGNAL_KINDS.indexOf(sample.kind);
    weights[index] += weight;
    alphas[index] += sample.opacity * weight;
    total += weight;
  }
  let winner = 4;
  let runnerUp = 0;
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] > weights[winner]) winner = i;
  }
  for (let i = 0; i < weights.length; i++) {
    if (i !== winner) runnerUp = Math.max(runnerUp, weights[i]);
  }
  const kind = SIGNAL_KINDS[winner];
  const rgb = WEATHER_SIGNAL_STYLES[kind].rgb;
  const boundaryFade = total > 0 ? smoothStep(0.06, 0.35, (weights[winner] - runnerUp) / total) : 0;
  const supportFade = 1 - smoothStep(1.6, supportSq, nearestSq);
  const opacity = kind === 'none' || total === 0 ? 0
    : alphas[winner] / weights[winner] * boundaryFade * supportFade;
  return { kind, r: rgb[0], g: rgb[1], b: rgb[2], a: opacity };
}

/** Colour identifies the event, while opacity/weight identify severity. Never guess a cause. */
export function weatherSignalPresentation(point: SignalPoint) {
  const risk = point.lightningRisk ?? 'LOW';
  let kind: WeatherSignalKind = 'none';
  if (risk !== 'LOW') {
    kind = point.lightningType === 'TRIGGERED_WINTER' ? 'triggered'
      : point.lightningType === 'NATURAL_TS' ? 'thunderstorm'
      : point.lightningType === 'CONVECTIVE_SHOWER' ? 'showers' : 'unclassified';
  }
  return { ...WEATHER_SIGNAL_STYLES[kind], kind, risk,
    opacity: risk === 'HIGH' ? 0.42 : risk === 'MODERATE' ? 0.28 : 0,
    severity: risk === 'HIGH' ? 'High' : risk === 'MODERATE' ? 'Caution' : 'No signal',
  };
}

/** Retain strike age without changing its event colour into a forecast category. */
export function observedLightningPresentation(ageMinutes: number) {
  return { colour: OBSERVED_LIGHTNING_COLOUR, opacity: ageMinutes < 5 ? 1 : ageMinutes < 15 ? 0.75 : 0.5 };
}
