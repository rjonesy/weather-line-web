'use client';

import {useRef,type ReactNode} from 'react';
import {usePullToClose,type GestureOwner} from '@/components/use-pull-to-close';
import {useCitySwipe} from '@/components/use-city-swipe';
import type {SwipeDirection} from '@/lib/city-swipe';

/** Keep gesture frames local so the forecast charts don't rerender while dragging. */
export function CityScreen({children,enabled,busy,label,onClose,onSwipe,canPrevious,canNext,entryDirection=0}:{children:ReactNode;enabled:boolean;busy:boolean;label:string;onClose:()=>void;onSwipe:(direction:SwipeDirection)=>boolean;canPrevious:boolean;canNext:boolean;entryDirection?:SwipeDirection|0}){
 const rootRef=useRef<HTMLElement>(null),swipeRef=useRef<HTMLDivElement>(null),gestureOwnerRef=useRef<GestureOwner>(null);
 const{pullDistance,isPulling}=usePullToClose({enabled,onClose,rootRef,gestureOwnerRef});
 useCitySwipe({enabled:enabled&&(canPrevious||canNext),rootRef:swipeRef,gestureOwnerRef,canPrevious,canNext,entryDirection,onSwipe});
 return <div ref={swipeRef} className="city-page" style={{transform:entryDirection?`translateX(${entryDirection*100}%)`:undefined}}><section ref={rootRef} className={`forecast-sheet city-screen ${isPulling?'is-pulling':''}`} style={{transform:pullDistance?`translateY(${pullDistance}px)`:undefined}} aria-busy={busy} aria-label={label}>{children}</section></div>;
}
