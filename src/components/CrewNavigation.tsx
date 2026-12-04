import { Building2, Map, Plane, Sun } from 'lucide-react';

export type CrewTab = 'today' | 'flights' | 'map' | 'rigs';
const tabs = [
  { id: 'today', label: 'Today', Icon: Sun },
  { id: 'flights', label: 'Flights', Icon: Plane },
  { id: 'map', label: 'Map', Icon: Map },
  { id: 'rigs', label: 'Rigs', Icon: Building2 },
] as const;

export function CrewNavigation({ active, onNavigate }: { active: CrewTab | null; onNavigate: (tab: CrewTab) => void }) {
  return <nav aria-label="Main" className="cc-main-nav">
    <div className="cc-main-nav-inner">
      {tabs.map(({ id, label, Icon }) => <button key={id} type="button" aria-current={active === id ? 'page' : undefined} onClick={() => onNavigate(id)}>
        <Icon size={21} strokeWidth={1.8} aria-hidden="true" /><span>{label}</span>
      </button>)}
    </div>
  </nav>;
}
