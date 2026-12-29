import { describe, expect, it } from 'vitest';
import {
  doSegmentsOverlap,
  getPgErrorCode,
  mapPgLockError,
} from '../../src/modules/inventory/inventory.repository.js';
import { ConflictError, ERROR_CODES } from '../../src/shared/errors.js';

describe('segment overlap detection (half-open intervals)', () => {
  it('treats adjacent segments as non-overlapping', () => {
    expect(doSegmentsOverlap(1, 3, 3, 5)).toBe(false);
    expect(doSegmentsOverlap(3, 5, 1, 3)).toBe(false);
  });

  it('detects disjoint segments as non-overlapping', () => {
    expect(doSegmentsOverlap(1, 2, 4, 6)).toBe(false);
    expect(doSegmentsOverlap(4, 6, 1, 2)).toBe(false);
  });

  it('detects identical, partial, and contained overlaps', () => {
    expect(doSegmentsOverlap(1, 4, 1, 4)).toBe(true);
    expect(doSegmentsOverlap(1, 4, 3, 5)).toBe(true);
    expect(doSegmentsOverlap(3, 5, 1, 4)).toBe(true);
    expect(doSegmentsOverlap(1, 6, 2, 4)).toBe(true);
    expect(doSegmentsOverlap(2, 4, 1, 6)).toBe(true);
  });

  it('extracts SQLSTATE codes and maps 55P03 and 23P01 to 409 domain errors', () => {
    expect(getPgErrorCode({ code: '55P03' })).toBe('55P03');
    expect(
      getPgErrorCode({
        meta: { driverAdapterError: { cause: { originalCode: '23P01' } } },
      }),
    ).toBe('23P01');

    expect(() => mapPgLockError({ code: '55P03' })).toThrowError(ConflictError);
    try {
      mapPgLockError({ code: '55P03' });
    } catch (err) {
      expect((err as ConflictError).statusCode).toBe(409);
      expect((err as ConflictError).code).toBe(ERROR_CODES.SEATS_LOCKED);
    }

    try {
      mapPgLockError({
        meta: { driverAdapterError: { cause: { originalCode: '23P01' } } },
      });
    } catch (err) {
      expect((err as ConflictError).statusCode).toBe(409);
      expect((err as ConflictError).code).toBe(ERROR_CODES.SEATS_UNAVAILABLE);
    }
  });
});
