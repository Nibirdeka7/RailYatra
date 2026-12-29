import { z } from 'zod/v4';
import { SeatType } from '../../generated/prisma/client.js';

const validDateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'date must be in YYYY-MM-DD format' })
  .refine(
    (value) => {
      const parsed = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    },
    { error: 'date must be a valid calendar date' },
  );

export const autocompleteQuerySchema = z.object({
  q: z.string().trim().min(1, { error: 'Search query "q" is required' }).max(80),
  limit: z.coerce.number().int().min(1).max(20).default(10),
});

export const searchTrainsQuerySchema = z.object({
  from: z.string().trim().min(1, { error: 'Origin station "from" is required' }).max(100),
  to: z.string().trim().min(1, { error: 'Destination station "to" is required' }).max(100),
  date: validDateOnlySchema.optional(),
  seatType: z
    .enum([
      SeatType.LOWER,
      SeatType.MIDDLE,
      SeatType.UPPER,
      SeatType.SIDE_LOWER,
      SeatType.SIDE_UPPER,
    ])
    .optional(),
});

export type AutocompleteQuery = z.infer<typeof autocompleteQuerySchema>;
export type SearchTrainsQuery = z.infer<typeof searchTrainsQuerySchema>;
