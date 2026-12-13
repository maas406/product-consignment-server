import { prisma } from '../config/prisma.js';
import { NotFoundError, BadRequestError, ForbiddenError } from '../utils/errors.js';
const num = (v) => Number(v || 0);
export class ReturnService {
    static async createReturn(requestedBy, data) {
        if (!Number.isInteger(data.quantity) || data.quantity <= 0) {
            throw new BadRequestError('Quantity must be a positive whole number');
        }
        const product = await prisma.product.findUnique({
            where: { id: data.productId },
            include: { consignor: true },
        });
        if (!product) {
            throw new NotFoundError('Product not found');
        }
        const requestingUser = await prisma.user.findUnique({ where: { id: requestedBy } });
        // Any return must reference a consignment that the requester is a party to.
        if (data.consignmentId) {
            const consignment = await prisma.consignment.findUnique({
                where: { id: data.consignmentId },
                include: { items: true },
            });
            if (!consignment) {
                throw new NotFoundError('Consignment not found');
            }
            const isParty = consignment.consignorId === requestedBy || consignment.consigneeId === requestedBy;
            if (!isParty) {
                throw new ForbiddenError('You are not a party to this consignment');
            }
            const consignmentItem = consignment.items.find((it) => it.productId === data.productId);
            if (!consignmentItem) {
                throw new BadRequestError('Product is not part of this consignment');
            }
            if (data.quantity > consignmentItem.quantity - consignmentItem.quantityReturned) {
                throw new BadRequestError(`Cannot return more than the remaining quantity (${consignmentItem.quantity - consignmentItem.quantityReturned}) of ${product.name} in this consignment`);
            }
        }
        else if (requestingUser?.role === 'CONSIGNOR') {
            // A consignor starting a return without a consignment reference must own the product.
            if (product.consignorId !== requestedBy) {
                throw new ForbiddenError('You can only return your own products');
            }
        }
        // Record the monetary value of the returned goods so it can reduce the
        // consignee's outstanding balance. Prefer the accepted consignment unit
        // price, falling back to the product's current price.
        let unitPrice = Number(product.unitPrice);
        if (data.consignmentId) {
            const consignmentItem = await prisma.consignmentItem.findFirst({
                where: {
                    consignmentId: data.consignmentId,
                    productId: data.productId,
                },
            });
            if (consignmentItem) {
                unitPrice = Number(consignmentItem.unitPrice);
            }
        }
        const value = num(unitPrice * data.quantity);
        const returnNumber = `RET-${Date.now().toString().slice(-8)}`;
        const returnRecord = await prisma.return.create({
            data: {
                returnNumber,
                productId: data.productId,
                consignmentId: data.consignmentId,
                quantity: data.quantity,
                value,
                reason: data.reason,
                status: 'PENDING',
                requestedBy,
            },
            include: {
                product: { select: { id: true, name: true, sku: true, consignorId: true } },
            },
        });
        // Notify consignor if requested by consignee, or consignee if requested by consignor
        const targetUserId = requestingUser?.role === 'CONSIGNEE' ? product.consignorId : requestedBy;
        if (targetUserId && targetUserId !== requestedBy) {
            await prisma.notification.create({
                data: {
                    userId: targetUserId,
                    title: 'New Return Request',
                    message: `Return request ${returnNumber} initiated for ${product.name} (${data.quantity} pcs).`,
                    type: 'INFO',
                },
            });
        }
        return returnRecord;
    }
    static async getReturns(query) {
        const page = Number(query.page) || 1;
        const limit = Number(query.limit) || 100;
        const skip = (page - 1) * limit;
        const where = {};
        if (query.status) {
            where.status = query.status;
        }
        if (query.userRole === 'CONSIGNOR' && query.userId) {
            where.OR = [
                { product: { consignorId: query.userId } },
                { requestedBy: query.userId },
            ];
        }
        else if (query.userRole === 'CONSIGNEE' && query.userId) {
            where.OR = [
                { requestedBy: query.userId },
                { consignment: { consigneeId: query.userId } },
            ];
        }
        else if (query.requestedBy) {
            where.requestedBy = query.requestedBy;
        }
        const [returns, total] = await Promise.all([
            prisma.return.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    product: true,
                    consignment: {
                        include: {
                            consignor: {
                                select: { id: true, firstName: true, lastName: true },
                            },
                            consignee: {
                                select: { id: true, firstName: true, lastName: true },
                            },
                        },
                    },
                    requestedByUser: {
                        select: { id: true, firstName: true, lastName: true, role: true },
                    },
                    processedByUser: {
                        select: { id: true, firstName: true, lastName: true, role: true },
                    },
                },
            }),
            prisma.return.count({ where }),
        ]);
        return {
            returns,
            meta: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
    }
    static async updateReturnStatus(id, processedBy, status) {
        const returnRecord = await prisma.return.findUnique({
            where: { id },
            include: { product: true },
        });
        if (!returnRecord) {
            throw new NotFoundError('Return record not found');
        }
        if (returnRecord.status === status) {
            return returnRecord;
        }
        return prisma.$transaction(async (tx) => {
            // If the return is approved, restock the product and track the returned
            // quantity against the consignment item so quantities can never exceed.
            if ((status === 'APPROVED' || status === 'COMPLETED') && returnRecord.status === 'PENDING') {
                const product = returnRecord.product;
                const newQty = product.quantity + returnRecord.quantity;
                await tx.product.update({
                    where: { id: product.id },
                    data: {
                        quantity: newQty,
                        status: 'AVAILABLE',
                    },
                });
                await tx.stockMovement.create({
                    data: {
                        productId: product.id,
                        type: 'RETURN',
                        quantity: returnRecord.quantity,
                        previousQuantity: product.quantity,
                        newQuantity: newQty,
                        reference: returnRecord.returnNumber,
                        notes: `Stock restocked from Return #${returnRecord.returnNumber}`,
                        createdById: processedBy,
                    },
                });
                if (returnRecord.consignmentId) {
                    await tx.consignmentItem.updateMany({
                        where: {
                            consignmentId: returnRecord.consignmentId,
                            productId: returnRecord.productId,
                        },
                        data: { quantityReturned: { increment: returnRecord.quantity } },
                    });
                }
            }
            const updated = await tx.return.update({
                where: { id },
                data: {
                    status,
                    processedBy,
                },
                include: { product: true },
            });
            // Send notification to requesting user
            await tx.notification.create({
                data: {
                    userId: returnRecord.requestedBy,
                    title: `Return Request ${status}`,
                    message: `Return request ${returnRecord.returnNumber} for ${returnRecord.product.name} has been set to ${status}.`,
                    type: status === 'APPROVED' || status === 'COMPLETED' ? 'SUCCESS' : 'WARNING',
                },
            });
            return updated;
        });
    }
}
