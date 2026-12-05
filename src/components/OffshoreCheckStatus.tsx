import React from 'react';
import type { OffshoreCheck } from '../types/coverage';
export function OffshoreCheckStatus({ checks = [], compact = false }: { checks?: OffshoreCheck[]; compact?: boolean }) {
  const check = [...checks].sort((a,b) => b.checkedAt - a.checkedAt)[0];
  if (!check || Date.now() - check.checkedAt > 120_000) return null;
  const seconds = check.nextSharedCheckAt === null ? null : Math.max(0, Math.ceil((check.nextSharedCheckAt - Date.now()) / 1000));
  const when = seconds === null ? '' : seconds === 0 ? ' · due now' : ` · due in ${seconds < 60 ? `${seconds}s` : `${Math.ceil(seconds / 60)}m`}`;
  return <p aria-label="Offshore coverage check" className={compact ? 'px-1 text-[11px] leading-relaxed text-slate-400' : 'rounded-lg border border-slate-700/70 bg-slate-900/60 px-3 py-2 text-xs leading-relaxed text-slate-300'}>
    {check.state === 'checking' ? 'Checking offshore feed…' : check.state === 'paused' ? 'Extra offshore checks paused within the free allowance' : check.state === 'unavailable' ? 'Extra offshore feed temporarily unavailable' :
      `${check.mode === 'follow-up' ? 'Faster offshore follow-up' : check.mode === 'scout' ? 'Offshore coverage scan' : 'Offshore check'}${when}`}
    {check.sharedAreas > 1 && <span className="text-slate-400"> · shared between {check.sharedAreas} areas</span>}
  </p>;
}
