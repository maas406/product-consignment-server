import { z } from 'zod';
export const createPaymentSchema = z.object({
    body: z.object({
        payerId: z.string().uuid('Invalid consignee ID'),
        amount: z.coerce.number().positive('Amount must be greater than 0'),
        category: z.enum(['SETTLEMENT', 'ADVANCE']).optional(),
        consignmentId: z.string().uuid('Invalid consignment ID').optional(),
        notes: z.string().optional(),
    }),
});
