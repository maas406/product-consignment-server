import { prisma } from '../config/prisma.js';
const num = (v) => Number(v || 0);
const LIABILITY_STATUSES = ['ACCEPTED', 'COMPLETED'];
export class ReportService {
    static async getDashboard(userId, role) {
        if (role === 'CONSIGNOR') {
            const [myProductsCount, totalConsignments, consignedValueAgg, receivedAgg, returnsAgg, recentConsignments,] = await Promise.all([
                prisma.product.count({ where: { consignorId: userId } }),
                prisma.consignment.count({ where: { consignorId: userId } }),
                prisma.consignment.aggregate({
                    where: { consignorId: userId, status: { in: LIABILITY_STATUSES } },
                    _sum: { totalAmount: true },
                }),
                prisma.payment.aggregate({
                    where: { receiverId: userId, status: 'PAID' },
                    _sum: { amount: true },
                }),
                prisma.return.aggregate({
                    where: { status: { in: ['APPROVED', 'COMPLETED'] }, consignment: { consignorId: userId } },
                    _sum: { value: true },
                }),
                prisma.consignment.findMany({
                    where: { consignorId: userId },
                    take: 5,
                    orderBy: { createdAt: 'desc' },
                    include: {
                        consignee: { select: { firstName: true, lastName: true } },
                        items: { select: { quantity: true } },
                    },
                }),
            ]);
            const consignedValue = num(consignedValueAgg._sum.totalAmount);
            const totalReceived = num(receivedAgg._sum.amount);
            const returnValue = num(returnsAgg._sum.value);
            return {
                role: 'CONSIGNOR',
                metrics: {
                    totalProducts: myProductsCount,
                    totalConsignments,
                    activeConsignments: totalConsignments,
                    totalConsignedValue: consignedValue,
                    totalReceived,
                    totalReturnValue: returnValue,
                    outstandingBalance: Math.max(0, consignedValue - returnValue - totalReceived),
                },
                recentConsignments,
            };
        }
        // CONSIGNEE Dashboard
        const [totalConsignments, activeConsignmentsAgg, paidAgg, returnsAgg, recentConsignments,] = await Promise.all([
            prisma.consignment.count({ where: { consigneeId: userId } }),
            prisma.consignment.aggregate({
                where: { consigneeId: userId, status: { in: LIABILITY_STATUSES } },
                _sum: { totalAmount: true },
            }),
            prisma.payment.aggregate({
                where: { payerId: userId, status: 'PAID' },
                _sum: { amount: true },
            }),
            prisma.return.aggregate({
                where: { status: { in: ['APPROVED', 'COMPLETED'] }, requestedBy: userId },
                _sum: { value: true },
            }),
            prisma.consignment.findMany({
                where: { consigneeId: userId },
                take: 5,
                orderBy: { createdAt: 'desc' },
                include: {
                    consignor: { select: { firstName: true, lastName: true } },
                    items: { select: { quantity: true } },
                },
            }),
        ]);
        const consignedValue = num(activeConsignmentsAgg._sum.totalAmount);
        const totalPaid = num(paidAgg._sum.amount);
        const returnValue = num(returnsAgg._sum.value);
        return {
            role: 'CONSIGNEE',
            metrics: {
                totalConsignmentsReceived: totalConsignments,
                activeConsignments: totalConsignments,
                totalConsignedValue: consignedValue,
                totalPaid,
                totalReturnValue: returnValue,
                outstandingBalance: Math.max(0, consignedValue - returnValue - totalPaid),
            },
            recentConsignments,
        };
    }
    static async getConsignmentReport(userId, userRole, status, startDate, endDate) {
        const where = {};
        if (userRole === 'CONSIGNOR')
            where.consignorId = userId;
        else if (userRole === 'CONSIGNEE')
            where.consigneeId = userId;
        if (status)
            where.status = status;
        if (startDate || endDate) {
            where.createdAt = {};
            if (startDate)
                where.createdAt.gte = new Date(startDate);
            if (endDate)
                where.createdAt.lte = new Date(endDate);
        }
        const [consignments, grouped, summary] = await Promise.all([
            prisma.consignment.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                include: {
                    consignor: { select: { id: true, firstName: true, lastName: true, email: true } },
                    consignee: { select: { id: true, firstName: true, lastName: true, email: true } },
                    items: {
                        include: { product: { select: { id: true, name: true, sku: true } } },
                    },
                },
            }),
            prisma.consignment.groupBy({
                by: ['status'],
                where,
                _count: { id: true },
                _sum: { totalAmount: true, totalQuantity: true },
            }),
            prisma.consignment.aggregate({
                where,
                _count: { id: true },
                _sum: { totalAmount: true, totalQuantity: true },
            }),
        ]);
        return {
            summary: {
                totalConsignments: summary._count.id,
                totalAmount: num(summary._sum.totalAmount),
                totalQuantity: num(summary._sum.totalQuantity),
                byStatus: Object.fromEntries(grouped.map((g) => [g.status, { count: g._count.id, amount: num(g._sum.totalAmount) }])),
            },
            consignments,
        };
    }
    static async getPaymentsReport(userId, userRole, startDate, endDate) {
        const where = {};
        if (userRole === 'CONSIGNOR')
            where.receiverId = userId;
        else if (userRole === 'CONSIGNEE')
            where.payerId = userId;
        if (startDate || endDate) {
            where.createdAt = {};
            if (startDate)
                where.createdAt.gte = new Date(startDate);
            if (endDate)
                where.createdAt.lte = new Date(endDate);
        }
        const [payments, totals] = await Promise.all([
            prisma.payment.findMany({
                where,
                orderBy: { createdAt: 'desc' },
                include: {
                    payer: { select: { id: true, firstName: true, lastName: true } },
                    receiver: { select: { id: true, firstName: true, lastName: true } },
                    consignment: { select: { id: true, code: true, status: true } },
                },
            }),
            prisma.payment.aggregate({
                where,
                _count: { id: true },
                _sum: { amount: true },
            }),
        ]);
        return {
            summary: {
                totalPayments: totals._count.id,
                totalAmount: num(totals._sum.amount),
            },
            payments,
        };
    }
}
