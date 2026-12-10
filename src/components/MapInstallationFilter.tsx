import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, Check, Star } from 'lucide-react';
import type { FieldOperator, InstallationOrAirport } from '../types/radar';
import { isOffshoreInstallation, matchesInstallationFilter, type InstallationFilter } from '../utils/installationFilter';

interface Props {
  value: InstallationFilter;
  companies: FieldOperator[];
  favouriteIds: string[];
  installations: InstallationOrAirport[];
  activeFacility: InstallationOrAirport;
  singleRigFocus: boolean;
  onToggleSingleRigFocus: () => void;
  onChange: (value: InstallationFilter) => void;
}

export function MapInstallationFilter({ value, companies, favouriteIds, installations, activeFacility, singleRigFocus, onToggleSingleRigFocus, onChange }: Props) {
  const container = useRef<HTMLElement>(null);
  const companyButton = useRef<HTMLButtonElement>(null);
  const optionsId = useId();
  const [companiesOpen, setCompaniesOpen] = useState(false);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (container.current && !container.current.contains(event.target as Node)) setCompaniesOpen(false);
    };
    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && companiesOpen) {
        setCompaniesOpen(false);
        companyButton.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeEscape);
    };
  }, [companiesOpen]);
  const choose = (mode: InstallationFilter['mode']) => {
    setCompaniesOpen(false);
    onChange({ ...value, mode });
  };
  const savedCount = installations.filter(f => isOffshoreInstallation(f) && favouriteIds.includes(f.id)).length;
  const selectedOutside = !matchesInstallationFilter(activeFacility, value, favouriteIds);
  const companySummary = value.companies.slice(0, 2).map(company => company === 'bp' ? 'BP' : company).join(' · ')
    + (value.companies.length > 2 ? ` +${value.companies.length - 2} more` : '');
  return <section ref={container} className="map-installation-filter cc-panel" aria-label="Map installations">
    <div className="cc-filter-heading">Show installations</div>
    <div className="cc-installation-choices">
      <button type="button" className="cc-filter-choice cc-filter-current" aria-label={`Focus only on ${activeFacility.shortName}`} aria-pressed={singleRigFocus} onClick={()=>{setCompaniesOpen(false);onToggleSingleRigFocus();}}>This site</button>
      <button type="button" className="cc-filter-choice" aria-pressed={!singleRigFocus && value.mode === 'favourites'} onClick={() => choose('favourites')}>Favourites</button>
      <button type="button" className="cc-filter-choice" aria-pressed={!singleRigFocus && value.mode === 'all'} onClick={() => choose('all')}>All</button>
      <button ref={companyButton} type="button" className="cc-filter-choice" data-active={!singleRigFocus && value.mode === 'companies'} aria-pressed={!singleRigFocus && value.mode === 'companies'} aria-expanded={companiesOpen} aria-controls={optionsId} onClick={() => setCompaniesOpen(open => !open)}>Companies<ChevronDown size={13} aria-hidden="true" /></button>
    </div>
        <div id={optionsId} hidden={!companiesOpen} className="cc-company-options" role="group" aria-label="Installation companies">
          <div className="cc-company-help">Choose one or more companies</div>
          {companies.map(company => <label key={company} className="cc-company-option">
            <input type="checkbox" checked={value.companies.includes(company)} onChange={event => onChange({
              mode: 'companies', companies: event.target.checked
                ? [...value.companies, company] : value.companies.filter(item => item !== company),
            })} />
            <span>{company === 'bp' ? 'BP' : company}</span>
            {value.companies.includes(company) && <Check size={14} aria-hidden="true" />}
          </label>)}
          <button type="button" className="cc-company-done" onClick={() => {
            setCompaniesOpen(false); companyButton.current?.focus();
          }}>Done</button>
        </div>
    <div className="cc-filter-context" data-phone-context={!singleRigFocus && (selectedOutside || value.mode !== 'all') ? 'true' : undefined} role="status">
      {singleRigFocus ? <><span>Single-rig focus is on.</span> <button type="button" className="hidden sm:inline-block" onClick={() => choose(value.mode)}>Show this selection</button></>
        : value.mode === 'favourites' ? <><Star size={12} aria-hidden="true" />{savedCount === 0 ? 'No favourite installations saved yet.' : `${savedCount} saved installation${savedCount === 1 ? '' : 's'}`}</>
        : value.mode === 'companies' ? companySummary || 'Choose companies from the dropdown.'
        : 'All installation companies'}
      {!singleRigFocus && selectedOutside && <span className="cc-selection-note">Selected location also shown: {activeFacility.shortName}</span>}
    </div>
    <p className="cc-filter-footnote">Airports and SAR bases stay visible.</p>
  </section>;
}
