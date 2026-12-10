import type { ReactNode } from 'react';
import { Building2, CloudRainWind, Compass, Map, Plane, Sun } from 'lucide-react';
import { HeaderTools } from './HeaderTools';

export type SitePage = 'map' | 'flights' | 'rigs' | 'weather' | 'today';
export const SITE_PAGES = [
  { id: 'map', label: 'Map', Icon: Map },
  { id: 'flights', label: 'Flights', Icon: Plane },
  { id: 'rigs', label: 'Rigs', Icon: Building2 },
  { id: 'weather', label: 'Weather', Icon: CloudRainWind },
  { id: 'today', label: 'Today', Icon: Sun },
] as const;

/** One mark, shared by every workspace rather than a logo per page. */
export function SiteLogo() {
  return <svg data-site-logo="helicopter" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 6h18M12 6v3" /><rect x="6" y="9" width="10" height="6" rx="3" /><path d="M16 12h5M8 18h6M11 15v3" />
  </svg>;
}

export function SiteHeader({ page, location, online, onNavigate, onWeather, onCompass, tools, quickLocation, mapFilter }: {
  page: SitePage; location: string; online: boolean; onNavigate: (page: SitePage) => void;
  onWeather: () => void; onCompass: () => void; tools: ReactNode; quickLocation: ReactNode; mapFilter: ReactNode;
}) {
  return <header className="cc-app-header cc-site-header">
    <button type="button" className="cc-site-identity" aria-label={`7-day weather for ${location}`} onClick={onWeather}>
      <span className="cc-site-brand"><SiteLogo /><span>ChopperCheck</span></span>
      <span className="cc-site-location" title={location}>{location}</span>
      <span className="cc-site-weather">7-day weather →</span>
    </button>
    <nav aria-label="Main" className="cc-main-nav">
      <div className="cc-main-nav-inner">
        {SITE_PAGES.map(({id,label,Icon})=><button type="button" key={id} aria-current={page===id?'page':undefined} onClick={()=>onNavigate(id)}><Icon size={19} strokeWidth={1.8} aria-hidden="true" /><span>{label}</span></button>)}
        <button type="button" onClick={onCompass}><Compass size={19} strokeWidth={1.8} aria-hidden="true" /><span>Compass</span></button>
      </div>
    </nav>
    <div className="cc-site-actions">
      {!online&&<span className="cc-site-offline">OFFLINE</span>}
      <div className="cc-site-context-slot">{page==='map'?mapFilter:<button type="button" onClick={()=>onNavigate('map')} className="cc-site-map-link cc-site-map-return">Back to map</button>}</div>
      {quickLocation}
      <HeaderTools>{tools}</HeaderTools>
    </div>
  </header>;
}
