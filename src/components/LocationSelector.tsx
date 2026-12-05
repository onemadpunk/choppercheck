import React from 'react';
import type { InstallationOrAirport } from '../types/radar';

/** Shared quick/tool selector keeps the established location groups and selection behaviour. */
export function LocationSelector({facilities,value,onSelect,label='Choose rig or airport',className='mt-1 min-h-11 w-full min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white'}:{facilities:InstallationOrAirport[];value:string;onSelect:(facility:InstallationOrAirport)=>void;label?:string;className?:string}) {
  return <select aria-label={label} value={value==='map-reference'?'':value} onChange={event=>{
    const found=facilities.find(f=>f.id===event.target.value);if(found)onSelect(found);
  }} className={className}>
            <option value="">Map reference (GPS / pan)</option>
            <optgroup label="Apache North Sea (Forties & Beryl)">
              {facilities
                .filter((f) => f.sector === 'apache_north_sea')
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName.includes(`(${f.code})`) ? f.shortName : `${f.shortName} (${f.code})`}
                  </option>
                ))}
            </optgroup>
            <optgroup label="West of Shetland (Clair, Glen Lyon, Rosebank)">
              {facilities
                .filter((f) => f.sector === 'west_of_shetland')
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName.includes(`(${f.code})`) ? f.shortName : `${f.shortName} (${f.code})`}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Scotland heliports, airports & SAR spots">
              {facilities
                .filter((f) => f.sector === 'scotland_airports')
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName}
                  </option>
                ))}
            </optgroup>
            <optgroup label="UK Central & Northern North Sea">
              {facilities
                .filter((f) => f.sector === 'uk_north_sea')
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName.includes(`(${f.code})`) ? f.shortName : `${f.shortName} (${f.code})`}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Irish Sea (Blackpool / Morecambe & Liverpool Bay)">
              {facilities
                .filter((f) => f.sector === 'irish_sea')
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName.includes(`(${f.code})`) ? f.shortName : `${f.shortName} (${f.code})`}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Southern North Sea (Norwich / Humberside)">
              {facilities
                .filter((f) => f.sector === 'southern_north_sea')
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName.includes(`(${f.code})`) ? f.shortName : `${f.shortName} (${f.code})`}
                  </option>
                ))}
            </optgroup>
            <optgroup label="All UK Regional, SAR & Onward Airports">
              {facilities
                .filter((f) => f.sector === 'uk_airports')
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName}
                  </option>
                ))}
            </optgroup>
            <optgroup label="Norwegian Continental Shelf">
              {facilities
                .filter((f) => f.sector === 'norway_ncs')
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.shortName.includes(`(${f.code})`) ? f.shortName : `${f.shortName} (${f.code})`}
                  </option>
                ))}
            </optgroup>
  </select>;
}
