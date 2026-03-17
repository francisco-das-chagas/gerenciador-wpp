/**
 * Decorator @ThrottleTracker() — Define o tipo de tracker para rate limiting.
 *
 * Por padrão, o rate limiter usa o IP do request.
 * Com este decorator, você pode mudar para:
 * - 'user'  → rate limit por userId (autenticado)
 * - 'phone' → rate limit por phoneNumberId (envio Meta)
 * - 'ip'    → rate limit por IP (explícito)
 *
 * @example
 * @ThrottleTracker('phone')     // Rate limit por phone_number_id
 * @Post('send')
 * send() { ... }
 *
 * @example
 * @ThrottleTracker('user')      // Rate limit por userId
 * @Post('contacts/import')
 * importBatch() { ... }
 */
import { SetMetadata } from '@nestjs/common';
import {
  THROTTLE_TRACKER_KEY,
  type ThrottleTrackerType,
} from './custom-throttler.guard';

export const ThrottleTracker = (type: ThrottleTrackerType) =>
  SetMetadata(THROTTLE_TRACKER_KEY, type);
