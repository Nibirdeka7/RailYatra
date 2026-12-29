import { describe, expect, it } from 'vitest';
import {
  autocompleteQuerySchema,
  searchTrainsQuerySchema,
} from '../../src/modules/search/search.schemas.js';

describe('search Zod v4 validation schemas', () => {
  it('validates autocomplete query and applies default limit', () => {
    const parsed = autocompleteQuerySchema.parse({ q: '  dehli  ' });
    expect(parsed).toEqual({ q: 'dehli', limit: 10 });
  });

  it('rejects empty or out-of-range autocomplete queries', () => {
    expect(autocompleteQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
    expect(autocompleteQuerySchema.safeParse({ q: 'del', limit: 50 }).success).toBe(false);
    expect(autocompleteQuerySchema.safeParse({ q: 'del', limit: 0 }).success).toBe(false);
  });

  it('validates valid train search query with optional date and seatType', () => {
    const parsed = searchTrainsQuerySchema.parse({
      from: 'NDLS',
      to: 'howra',
      date: '2026-12-31',
      seatType: 'LOWER',
    });

    expect(parsed).toEqual({
      from: 'NDLS',
      to: 'howra',
      date: '2026-12-31',
      seatType: 'LOWER',
    });
  });

  it('rejects invalid calendar dates and unknown seat types', () => {
    expect(
      searchTrainsQuerySchema.safeParse({ from: 'NDLS', to: 'HWH', date: '2026-02-30' }).success,
    ).toBe(false);
    expect(
      searchTrainsQuerySchema.safeParse({ from: 'NDLS', to: 'HWH', date: '31-12-2026' }).success,
    ).toBe(false);
    expect(
      searchTrainsQuerySchema.safeParse({ from: 'NDLS', to: 'HWH', seatType: 'SLEEPER' }).success,
    ).toBe(false);
    expect(searchTrainsQuerySchema.safeParse({ from: '', to: 'HWH' }).success).toBe(false);
  });
});
