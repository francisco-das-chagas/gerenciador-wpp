/**
 * Barrel export — Throttle module.
 */
export { CustomThrottlerGuard } from './custom-throttler.guard';
export { ThrottleTracker } from './throttle-tracker.decorator';
export {
  THROTTLE_GLOBAL,
  THROTTLE_AUTH,
  THROTTLE_API,
  THROTTLE_MESSAGE,
  RATE_LIMIT_HEADERS,
} from './throttle.constants';
export { THROTTLE_TRACKER_KEY } from './custom-throttler.guard';
export type { ThrottleTrackerType } from './custom-throttler.guard';
