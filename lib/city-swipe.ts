import type {Place} from './weather.ts';

/** Finger left opens the next saved place; finger right opens the previous. */
export type SwipeDirection = -1 | 1;
export type SwipePoint = {x: number; y: number; time: number};
export type CitySwipe = {
  start: SwipePoint;
  last: SwipePoint;
  phase: 'pending' | 'horizontal' | 'cancelled';
  offset: number;
  /** Horizontal velocity in pixels per millisecond. */
  velocity: number;
  lastMotionTime: number;
  claimed: boolean;
};

const edge = 24, intent = 12, horizontalRatio = 1.2, velocityAge = 120;
const validPoint = (point: SwipePoint) => Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.time);
const cancelled = (gesture: CitySwipe): CitySwipe => ({...gesture, phase: 'cancelled', offset: 0, velocity: 0});

export function beginCitySwipe(point: SwipePoint, {width, eligible = true, touches = 1}: {width: number; eligible?: boolean; touches?: number}): CitySwipe | null {
  if (!eligible || touches !== 1 || !validPoint(point) || !Number.isFinite(width) || width <= edge * 2
    || point.x <= edge || point.x >= width - edge) return null;
  return {start: {...point}, last: {...point}, phase: 'pending', offset: 0, velocity: 0, lastMotionTime: point.time, claimed: false};
}

export function moveCitySwipe(gesture: CitySwipe, point: SwipePoint, {touches = 1}: {touches?: number} = {}): CitySwipe {
  if (gesture.phase === 'cancelled') return gesture;
  if (touches !== 1 || !validPoint(point) || point.time < gesture.last.time) return cancelled(gesture);
  const dx = point.x - gesture.start.x, dy = point.y - gesture.start.y;
  const elapsed = point.time - gesture.last.time, movement = point.x - gesture.last.x;
  let velocity = gesture.velocity, lastMotionTime = gesture.lastMotionTime;
  if (movement !== 0) {
    velocity = elapsed > 0 ? movement / elapsed : 0;
    lastMotionTime = point.time;
  } else if (point.time - lastMotionTime > velocityAge) velocity = 0;
  const next = {...gesture, last: {...point}, velocity, lastMotionTime};
  if (gesture.phase === 'pending') {
    if (Math.hypot(dx, dy) < intent) return next;
    // Once vertical intent wins, a later turn cannot steal the native scroll.
    if (Math.abs(dy) >= Math.abs(dx)) return cancelled(next);
    if (Math.abs(dx) < Math.abs(dy) * horizontalRatio) return next;
  }
  return {...next, phase: 'horizontal', offset: dx, claimed: true};
}

/** Reserve a clear first horizontal move before native scrolling takes over. */
export function isEarlyHorizontalSwipe(gesture: CitySwipe, point: SwipePoint): boolean {
  if (gesture.phase !== 'pending' || !validPoint(point)) return false;
  const dx = point.x - gesture.start.x, dy = point.y - gesture.start.y;
  return Math.abs(dx) >= 4 && Math.abs(dx) >= Math.abs(dy) * 2;
}

/** Call moveCitySwipe with the release point/time first, even when unchanged. */
export function citySwipeDirection(gesture: CitySwipe | null, width: number): SwipeDirection | null {
  if (!gesture || gesture.phase !== 'horizontal' || !Number.isFinite(width) || width <= edge * 2) return null;
  const {offset, velocity} = gesture;
  if (!Number.isFinite(offset) || !Number.isFinite(velocity) || offset === 0) return null;
  const projected = offset + velocity * 140;
  if (Math.sign(projected) !== Math.sign(offset)) return null;
  const threshold = Math.max(72, Math.min(110, width * 0.25));
  // Projected travel can revoke a distance commit when the finger turns back.
  const distance = Math.abs(offset) >= threshold && Math.abs(projected) >= threshold;
  const flick = Math.abs(offset) >= 24 && Math.abs(velocity) >= 0.5 && Math.sign(velocity) === Math.sign(offset);
  return distance || flick ? offset < 0 ? 1 : -1 : null;
}

export function citySwipeTranslation(gesture: CitySwipe | null, canPrevious: boolean, canNext: boolean): number {
  if (!gesture || gesture.phase !== 'horizontal') return 0;
  return gesture.offset * ((gesture.offset > 0 ? canPrevious : canNext) ? 1 : 0.2);
}

/** Read the latest saved order on release; no wrap, fallback city, or insertion. */
export function adjacentSavedPlace(places: readonly Place[], activeId: string, direction: SwipeDirection): Place | undefined {
  if (places.length <= 1 || (direction !== -1 && direction !== 1)) return undefined;
  const index = places.findIndex(place => place.id === activeId);
  return index < 0 ? undefined : places[index + direction];
}
