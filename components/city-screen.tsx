'use client';

import {useRef,type ReactNode} from 'react';
import {usePullToClose,type GestureOwner} from '@/components/use-pull-to-close';
import {useCitySwipe} from '@/components/use-city-swipe';
import type {SwipeDirection} from '@/lib/city-swipe';
import './city-screen.css';

/** Keep gesture frames local so the real forecast layers don't rerender while dragging. */
export function CityScreen({children,previous,next,enabled,busy,label,onClose,onSwipe,canPrevious,canNext,gestureKey}:{children:ReactNode;previous?:ReactNode;next?:ReactNode;enabled:boolean;busy:boolean;label:string;onClose:()=>void;onSwipe:(direction:SwipeDirection)=>boolean;canPrevious:boolean;canNext:boolean;gestureKey?:string}){
 const rootRef=useRef<HTMLElement>(null),swipeRef=useRef<HTMLDivElement>(null),previousRef=useRef<HTMLDivElement>(null),nextRef=useRef<HTMLDivElement>(null),gestureOwnerRef=useRef<GestureOwner>(null);
 const{pullDistance,isPulling}=usePullToClose({enabled,onClose,rootRef,gestureOwnerRef});
 useCitySwipe({enabled:enabled&&(canPrevious||canNext),rootRef:swipeRef,previousRef,nextRef,gestureOwnerRef,canPrevious,canNext,gestureKey,onSwipe});
 return <div className="city-stage">
 {previous&&<div ref={previousRef} className="city-preview is-previous" aria-hidden="true" inert><section className="forecast-sheet city-screen">{previous}</section></div>}
 {next&&<div ref={nextRef} className="city-preview is-next" aria-hidden="true" inert><section className="forecast-sheet city-screen">{next}</section></div>}
 <div ref={swipeRef} className="city-page"><section ref={rootRef} className={`forecast-sheet city-screen ${isPulling?'is-pulling':''}`} style={{transform:pullDistance?`translateY(${pullDistance}px)`:undefined}} aria-busy={busy} aria-label={label}>{children}</section></div>
 </div>;
}
