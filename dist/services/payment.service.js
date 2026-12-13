import { prisma } from '../config/prisma.js';
import { NotFoundError, BadRequestError } from '../utils/errors.js';
const LIABILITY_STATUSES = ['ACCEPTED', 'COMPLETED'];
const num = (v) => Number(v || 0);
export class PaymentService {
    static async createPayment(data) {
        const payer = await prisma.user.findUnique({ where: { id: data.payerId } });
        if (!payer) {
            throw new NotFoundError('Consignee payer not found');
        }
        if (payer.role !== 'CONSIGNEE') {
            throw new BadRequestError('Payer must be a consignee');
        }
        const receiver = await prisma.user.findUnique({ where: { id: data.receiverId } });
        if (!receiver) {
            throw new NotFoundError('Consignor recipient not found');
        }
        if (receiver.role !== 'CONSIGNOR') {
            throw new BadRequestError('Recipient must be a consignor');
        }
        if (data.amount <= 0) {
            throw new BadRequestError('Amount must be greater than 0');
        }
        // If a consignment is referenced, the payment must be between its parties
        if (data.consignmentId) {
            const consignment = await prisma.consignment.findUnique({
                where: { id: data.consignmentId },
            });
            if (!consignment) {
                throw new NotFoundError('Consignment not found');
            }
            if (consignment.consigneeId !== data.payerId || consignment.consignorId !== data.receiverId) {
                throw new BadRequestError('Payment consignment is not between this consignor and consignee');
            }
            if (!LIABILITY_STATUSES.includes(consignment.status)) {
                throw new BadRequestError(`Payments can only be recorded for consignments with status ${LIABILITY_STATUSES.join(' or ')}`);
            }
        }
        const reference = `CASH-${Date.now().toString().slice(-8)}`;
        const payment = await prisma.payment.create({
            data: {
                reference,
                payerId: data.payerId,
                receiverId: data.receiverId,
                consignmentId: data.consignmentId,
                amount: data.amount,
                category: data.category || 'SETTLEMENT',
                method: 'CASH',
                status: 'PAID',
                notes: data.notes,
            },
            include: {
                payer: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
                receiver: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
                consignment: { select: { id: true, code: true, status: true } },
            },
        });
        // Send notification to Consignee (payer) that payment was recorded
        await prisma.notification.create({
            data: {
                userId: data.payerId,
                title: 'Cash Payment Recorded',
                message: `Cash payment of ₦${data.amount} (${reference}) recorded by consignor ${payment.receiver.firstName} ${payment.receiver.lastName}. It has been applied to your outstanding balance.`,
                type: 'SUCCESS',
            },
        });
        return payment;
    }
    static async getPayments(query) {
        const page = Number(query.page) || 1;
        const limit = Number(query.limit) || 100;
        const skip = (page - 1) * limit;
        const where = {};
        if (query.userId) {
            where.OR = [{ payerId: query.userId }, { receiverId: query.userId }];
        }
        const [payments, total] = await Promise.all([
            prisma.payment.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    payer: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
                    receiver: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
                    consignment: { select: { id: true, code: true, status: true } },
                },
            }),
            prisma.payment.count({ where }),
        ]);
        return {
            payments,
            meta: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
    }
    static async getPaymentSummary(userId, userRole) {
        // The outstanding balance is mirrored on BOTH sides:
        //   Liability (consigned value) = total value of consignments accepted by
        //     the consignee (and therefore owed to the consignor), tracked at the
        //     moment a consignment is accepted / handed over.
        //   Deductions                = value of returned (unsold) goods
        //   Credits (payments made)   = cash paid by the consignee / received by
        //     the consignor (both SETTLEMENT and ADVANCE reduce the balance;
        //     any excess becomes advance credit).
        //   Outstanding balance       = consigned value - returns - payments
        const consignmentWhere = userRole === 'CONSIGNEE'
            ? { consigneeId: userId }
            : { consignorId: userId };
        const [consignedAgg, returnsAgg, paymentsAgg] = await Promise.all([
            // Recorded total amount of every accepted/handed-over consignment.
            prisma.consignment.aggregate({
                where: { ...consignmentWhere, status: { in: LIABILITY_STATUSES } },
                _sum: { totalAmount: true },
            }),
            // Value of goods returned (reduces what is owed).
            prisma.return.aggregate({
                where: {
                    status: { in: ['APPROVED', 'COMPLETED'] },
                    ...(userRole === 'CONSIGNEE'
                        ? { requestedBy: userId }
                        : { consignment: { consignorId: userId } }),
                },
                _sum: { value: true },
            }),
            // Cash paid by the consignee (payer) / received by the consignor.
            prisma.payment.aggregate({
                where: {
                    status: 'PAID',
                    ...(userRole === 'CONSIGNEE' ? { payerId: userId } : { receiverId: userId }),
                },
                _sum: { amount: true },
            }),
        ]);
        const consignedValue = num(consignedAgg._sum?.totalAmount);
        const returnValue = num(returnsAgg._sum?.value);
        const totalCashPaid = num(paymentsAgg._sum?.amount);
        const balance = consignedValue - returnValue - totalCashPaid;
        const advanceAmount = Math.max(0, -balance);
        const outstandingBalance = Math.max(0, balance);
        let paymentStatus = 'UNPAID';
        if (consignedValue === 0) {
            paymentStatus = totalCashPaid > 0 ? 'ADVANCE_CREDIT' : 'SETTLED';
        }
        else if (advanceAmount > 0) {
            paymentStatus = 'ADVANCE_CREDIT';
        }
        else if (outstandingBalance <= 0 && totalCashPaid > 0) {
            paymentStatus = 'PAID';
        }
        else if (totalCashPaid > 0) {
            paymentStatus = 'PARTIALLY_PAID';
        }
        return {
            totalConsignedValue: consignedValue,
            totalReturnValue: returnValue,
            totalCashPaid,
            outstandingBalance,
            advanceAmount,
            paymentStatus,
        };
    }
}
