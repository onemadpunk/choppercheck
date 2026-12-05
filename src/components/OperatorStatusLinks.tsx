import React from 'react';
export const OPERATOR_STATUS_LINKS = [
  { name: 'Sumburgh Airport', url: 'https://www.hial.co.uk/sumburgh-airport' },
  { name: 'Bristow', url: 'https://www.bristowgroup.com/flight-status' },
  { name: 'CHC', url: 'https://aims-scheduler.chc.ca/FlightDisplay.aspx' },
  { name: 'NHV', url: 'https://flights.nhv.be/' },
  { name: 'OHS', url: 'https://ultimate-aviation.net/flight-times/' },
  { name: 'HCA Helidecks (Free HLL)', url: 'https://www.helidecks.org/' },
  { name: 'Cefas WaveNet (Buoys)', url: 'https://wavenet.cefas.co.uk/map' },
  { name: 'HeliMet (HMS)', url: 'https://www.helimet.com/' },
  { name: 'Kingfisher (Rig Moves)', url: 'https://kingfisherbulletin.org/' },
];
export const OperatorStatusLinks = () => <details className="rounded-lg border border-slate-800 px-3 text-xs">
  <summary className="min-h-11 cursor-pointer py-3 font-semibold text-slate-300">Official boards &amp; resources</summary>
  <div className="space-y-3 pb-3">{[{label:'Flight boards',links:OPERATOR_STATUS_LINKS.slice(0,5)},{label:'Offshore resources',links:OPERATOR_STATUS_LINKS.slice(5)}].map(({label,links})=><div key={label}><p className="mb-2 text-[11px] text-slate-500">{label}</p><div className="flex flex-wrap gap-x-3 gap-y-2">{links.map(link=><a key={link.name} href={link.url} target="_blank" rel="noopener noreferrer" className="min-h-6 text-cyan-300 underline">{link.name} ↗</a>)}</div></div>)}
    <p className="text-[11px] leading-relaxed text-slate-500">Check your operator’s instructions for check-in and flight changes.</p>
  </div>
</details>;
