import { ArgumentsHost, Catch, HttpException, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { InventoryError } from './inventory/slot-grid';
import { KheloMoreFilter } from './integrations/khelomore/khelomore.filter';
import {PlayoFilter} from './integrations/playo/playo.filter';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const request=host.switchToHttp().getRequest<{url:string}>();
    if(request.url.startsWith('/integrations/playo/v1/')){new PlayoFilter().catch(exception,host);return;}
    if(request.url.startsWith('/integrations/khelomore/')){new KheloMoreFilter().catch(exception,host);return;}
    const response = host.switchToHttp().getResponse<Response>();
    if (exception instanceof InventoryError) {
      response.status(exception.status).json({ error: { code: exception.code, message: exception.code,
        ...(exception.slots.length ? { details: { unavailableSlots: exception.slots } } : {}) } });
      return;
    }
    const raw=typeof exception==='object'&&exception!==null?exception as {type?:string}:{};
    const status = exception instanceof HttpException ? exception.getStatus() : raw.type==='entity.parse.failed'?400:raw.type==='entity.too.large'?413:500;
    const codes: Record<number, string> = {
      400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN', 404: 'NOT_FOUND',
      409: 'CONFLICT', 422: 'UNPROCESSABLE_ENTITY',
      413: 'PAYLOAD_TOO_LARGE', 429: 'RATE_LIMITED', 503: 'SERVICE_UNAVAILABLE',
    };
    const body=exception instanceof HttpException?exception.getResponse():undefined;
    const reason=typeof body==='object'&&body!==null?(body as {message?:unknown}).message:undefined;
    const safeReasons=new Set(['COLLECTIONS_DISABLED','MEMBERSHIP_PAYMENT_SPLIT_REQUIRED','COLLECTION_EXCEEDS_BALANCE','COLLECTION_REFERENCE_CONFLICT','COLLECTION_AMOUNT_INVALID','UPI_REFERENCE_USED','CASH_DAY_CLOSED','REFUND_EXCEEDS_COLLECTION','REFUND_REASON_REQUIRED','MEMBERSHIP_COLLECTION_LINKED','CASH_DIFFERENCE_NOTE_REQUIRED','CASH_CLOSING_CHANGED','CASH_HANDOVER_ACKNOWLEDGED','CASH_REOPEN_TODAY_ONLY','BANK_REVIEW_CHANGED','POLICY_INVALID','POLICY_OVERLAP','POLICY_GRID_MISMATCH','POLICY_SELECT_INTEGRATION','POLICY_VERSION_CHANGED','CSRF_INVALID','STAFF_ORIGIN_MISMATCH','OFFLINE_BOOKINGS_DISABLED','REPORT_EXPORT_TOO_LARGE','REPORT_TOTAL_TOO_LARGE','INVALID_REPORT_RANGE','RENTAL_RATE_CHANGED','RENTAL_REFERENCE_CONFLICT','RENTAL_BOOKING_NOT_CONFIRMED','RENTAL_ITEM_DISABLED','RENTAL_SPORT_MISMATCH','RENTAL_SPORT_UNAVAILABLE','RENTAL_ALREADY_RETURNED','RENTAL_AMOUNT_TOO_LARGE','RENTAL_BOOKING_LIST_TOO_LARGE','RENTAL_DURATION_INVALID','RATE_NOT_CONFIGURED','RATE_DURATION_CHANGED','QUOTE_REFRESH_REQUIRED','SCHEDULE_VERSION_CHANGED','SCHEDULE_CONFIGURATION_INCOMPLETE','PARTNER_COORDINATION_REQUIRED','SCHEDULE_HAS_ALLOCATION_HISTORY','RESOURCE_HAS_ACTIVE_ALLOCATIONS','INVALID_SCHEDULE_GRID','GOODS_DISABLED','GOODS_VERSION_CHANGED','GOODS_IMMUTABLE_SKU','GOODS_SKU_EXISTS','GOODS_FUTURE_DATE','GOODS_REFERENCE_CONFLICT','GOODS_ITEM_INACTIVE','GOODS_PRICE_BELOW_MINIMUM','GOODS_INSUFFICIENT_STOCK','GOODS_AMOUNT_TOO_LARGE','GOODS_CSV_HEADERS','GOODS_CSV_EMPTY','GOODS_IMPORT_EXPIRED','GOODS_EXPORT_TOO_LARGE']);
    safeReasons.add('UPI_QR_IMAGE_INVALID');
    safeReasons.add('UPI_QR_PROFILE_CHANGED');
    safeReasons.add('UPI_QR_PROFILE_REQUIRED');
    safeReasons.add('UPI_QR_PROFILE_INVALID');
    safeReasons.add('UPI_QR_NOT_CONFIGURED');
    const code=typeof reason==='string'&&safeReasons.has(reason)?reason:codes[status]??'INTERNAL_ERROR';
    response.status(status).json({ error: { code, message: status >= 500 ? 'Service unavailable' : 'Request could not be completed' } });
  }
}

