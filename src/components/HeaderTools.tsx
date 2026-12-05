import React, { useEffect, useRef } from 'react';
import { ChevronDown } from 'lucide-react';

/** Native disclosure keeps secondary controls available without crowding the map header. */
export function HeaderTools({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(event.target as Node)) ref.current.open = false;
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, []);
  const close = () => { if (ref.current) ref.current.open = false; };
  return <details ref={ref} className="relative" onKeyDown={event => {
    if (event.key === 'Escape') { close(); ref.current?.querySelector('summary')?.focus(); event.stopPropagation(); }
  }}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-200 [&::-webkit-details-marker]:hidden">Tools <ChevronDown className="h-3 w-3" /></summary>
    <div aria-label="Header tools" className="absolute right-0 top-full z-[700] mt-2 grid max-h-[calc(100dvh-10rem)] w-80 max-w-[calc(100vw-1.25rem)] gap-3 overflow-y-auto rounded-xl border border-slate-700 bg-slate-950 p-4 shadow-xl"
      onChange={event => { if (event.target instanceof HTMLSelectElement) { close(); ref.current?.querySelector('summary')?.focus(); } }}
      onClick={event => { if ((event.target as Element).closest('button')) close(); }}>
      {children}
    </div>
  </details>;
}
