import { z } from 'zod/v4';

export const paymentOrderIdParamsSchema = z.object({
  paymentOrderId: z.uuid({ error: 'Invalid paymentOrderId' }),
});

export type PaymentOrderIdParams = z.infer<typeof paymentOrderIdParamsSchema>;
