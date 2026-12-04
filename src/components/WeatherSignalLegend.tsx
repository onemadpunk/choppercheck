import { OBSERVED_LIGHTNING_COLOUR, WEATHER_SIGNAL_STYLES } from '../utils/weatherSignals';

export function WeatherSignalLegend({ hasUnclassified = false }: { hasUnclassified?: boolean }) {
  const kinds = ['triggered', 'thunderstorm', 'showers', ...(hasUnclassified ? ['unclassified'] as const : [])] as const;
  return <section aria-label="Weather event colours" className="space-y-1.5 font-sans text-xs text-slate-200">
    {kinds.map(kind => <div key={kind} className="flex items-center gap-2" data-weather-kind={kind}>
      <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: WEATHER_SIGNAL_STYLES[kind].colour }} />
      <span>{WEATHER_SIGNAL_STYLES[kind].label} <span className="text-slate-400">(estimated)</span></span>
    </div>)}
    <div className="flex items-center gap-2" data-weather-kind="observed">
      <span aria-hidden="true" className="w-3 shrink-0 text-center font-bold" style={{ color: OBSERVED_LIGHTNING_COLOUR }}>ϟ</span>
      <span>Reported lightning strikes <span className="text-slate-400">(separate layer)</span></span>
    </div>
    <p className="text-[11px] leading-snug text-slate-400">Colour identifies the weather type. Stronger shading means higher estimated severity. Reported strikes do not identify the triggering cause.</p>
  </section>;
}
