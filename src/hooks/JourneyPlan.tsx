import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { JourneyLeg } from '../types/journey';
import { JOURNEY_KEY, MAX_JOURNEY_LEGS, insertJourneyLeg, moveJourneyLeg, readJourney, validJourneyLeg } from '../utils/journey';
interface JourneyPlan { legs:JourneyLeg[]; add:(leg:JourneyLeg)=>boolean; update:(leg:JourneyLeg)=>void; remove:(id:string)=>void; move:(id:string,delta:number)=>void }
const Context=createContext<JourneyPlan | null>(null);
export function JourneyProvider({children}:{children:React.ReactNode}) {
  const [legs,setLegs]=useState<JourneyLeg[]>(()=>{try{return readJourney(localStorage.getItem(JOURNEY_KEY));}catch{return [];}});
  useEffect(()=>{try{localStorage.setItem(JOURNEY_KEY,JSON.stringify({version:1,legs}));}catch{/* retain in-memory plan */}},[legs]);
  const add=useCallback((leg:JourneyLeg)=>{
    if(!validJourneyLeg(leg)||legs.length>=MAX_JOURNEY_LEGS||legs.some(row=>row.id===leg.id))return false;
    setLegs(previous=>insertJourneyLeg(previous,leg));return true;
  },[legs]);
  return <Context.Provider value={{legs,add,update:leg=>{if(validJourneyLeg(leg)&&!leg.published)setLegs(previous=>previous.map(old=>old.id===leg.id&&!old.published?leg:old));},
    remove:id=>setLegs(previous=>previous.filter(leg=>leg.id!==id)),
    move:(id,delta)=>setLegs(previous=>moveJourneyLeg(previous,id,delta))}}>{children}</Context.Provider>;
}
export function useJourneyPlan() { const plan=useContext(Context); if(!plan)throw new Error('Journey provider missing'); return plan; }
