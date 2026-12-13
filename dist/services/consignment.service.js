import { prisma } from '../config/prisma.js';
import { NotFoundError, BadRequestError, ForbiddenError } from '../utils/errors.js';
// Allowed status transitions per business workflow:
//   REQUESTED -> ACCEPTED (consignor accepts & hands over)
//   REQUESTED -> REJECTED (consignor declines)
//   ACCEPTED  -> COMPLETED (consignee confirms completion/settlement)
const TRANSITIONS = {
    REQUESTED: ['ACCEPTED', 'REJECTED'],
    ACCEPTED: ['COMPLETED'],
    REJECTED: [],
    COMPLETED: [],
};
export class ConsignmentService {
    // Consignee requests products from Consignor
    static async requestConsignment(consigneeId, data) {
        const consignor = await prisma.user.findUnique({
            where: { id: data.consignorId },
        });
        if (!consignor || consignor.role !== 'CONSIGNOR') {
            throw new BadRequestError('Invalid consignor user specified');
        }
        if (consignor.id === consigneeId) {
            throw new BadRequestError('You cannot request products from yourself');
        }
        const consignee = await prisma.user.findUnique({
            where: { id: consigneeId },
        });
        if (!consignee || consignee.role !== 'CONSIGNEE') {
            throw new BadRequestError('Invalid consignee user');
        }
        const itemProductIds = data.items.map((item) => item.productId);
        if (new Set(itemProductIds).size !== itemProductIds.length) {
            throw new BadRequestError('Duplicate products are not allowed in a request');
        }
        const products = await prisma.product.findMany({
            where: { id: { in: itemProductIds } },
        });
        let totalQuantity = 0;
        let totalAmount = 0;
        const itemsData = [];
        for (const item of data.items) {
            if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
                throw new BadRequestError('Quantity must be a positive whole number');
            }
            const product = products.find((p) => p.id === item.productId);
            if (!product) {
                throw new NotFoundError(`Product ${item.productId} not found`);
            }
            if (product.consignorId !== data.consignorId) {
                throw new ForbiddenError(`Product ${product.name} does not belong to the requested consignor`);
            }
            if (product.status !== 'AVAILABLE') {
                throw new BadRequestError(`Product ${product.name} is not available for consignment`);
            }
            const unitPrice = Number(product.unitPrice);
            totalQuantity += item.quantity;
            totalAmount += item.quantity * unitPrice;
            itemsData.push({
                productId: item.productId,
                quantity: item.quantity,
                unitPrice,
            });
        }
        const consignmentCode = `CSG-${Date.now().toString().slice(-6)}`;
        const [consignment] = await prisma.$transaction([
            prisma.consignment.create({
                data: {
                    code: consignmentCode,
                    consignorId: data.consignorId,
                    consigneeId,
                    status: 'REQUESTED',
                    notes: data.notes,
                    totalQuantity,
                    totalAmount,
                    items: {
                        create: itemsData,
                    },
                },
                include: {
                    items: { include: { product: true } },
                    consignor: { select: { id: true, firstName: true, lastName: true, email: true } },
                    consignee: { select: { id: true, firstName: true, lastName: true, email: true } },
                },
            }),
            prisma.notification.create({
                data: {
                    userId: data.consignorId,
                    title: 'New Product Request from Consignee',
                    message: `Consignee ${consignee?.firstName || ''} ${consignee?.lastName || ''} requested ${totalQuantity} items (${consignmentCode})`,
                    type: 'INFO',
                },
            }),
        ]);
        return consignment;
    }
    // Consignor dispatches directly to a consignee
    static async createConsignment(consignorId, data) {
        const consignee = await prisma.user.findUnique({
            where: { id: data.consigneeId },
        });
        if (!consignee || consignee.role !== 'CONSIGNEE') {
            throw new BadRequestError('Invalid consignee user specified');
        }
        if (consignee.id === consignorId) {
            throw new BadRequestError('You cannot consign products to yourself');
        }
        const consignor = await prisma.user.findUnique({
            where: { id: consignorId },
        });
        const itemProductIds = data.items.map((item) => item.productId);
        if (new Set(itemProductIds).size !== itemProductIds.length) {
            throw new BadRequestError('Duplicate products are not allowed in a consignment');
        }
        const products = await prisma.product.findMany({
            where: { id: { in: itemProductIds } },
        });
        let totalQuantity = 0;
        let totalAmount = 0;
        let itemsData = [];
        const stockMovements = [];
        const productUpdates = [];
        const consignmentCode = `CSG-${Date.now().toString().slice(-6)}`;
        for (const item of data.items) {
            if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
                throw new BadRequestError('Quantity must be a positive whole number');
            }
            const product = products.find((p) => p.id === item.productId);
            if (!product) {
                throw new NotFoundError(`Product ${item.productId} not found`);
            }
            if (product.consignorId !== consignorId) {
                throw new ForbiddenError(`Product ${product.name} does not belong to you`);
            }
            if (product.status !== 'AVAILABLE') {
                throw new BadRequestError(`Product ${product.name} is not available for consignment`);
            }
            if (product.quantity < item.quantity) {
                throw new BadRequestError(`Insufficient stock for product ${product.name}. Available: ${product.quantity}`);
            }
            // Unit price is always taken from the product record — never from the client
            const unitPrice = Number(product.unitPrice);
            totalQuantity += item.quantity;
            totalAmount += item.quantity * unitPrice;
            const newQty = product.quantity - item.quantity;
            productUpdates.push(prisma.product.update({
                where: { id: product.id },
                data: {
                    quantity: newQty,
                    status: newQty === 0 ? 'OUT_OF_STOCK' : product.status,
                },
            }));
            stockMovements.push({
                productId: product.id,
                type: 'CONSIGNMENT_OUT',
                quantity: item.quantity,
                previousQuantity: product.quantity,
                newQuantity: newQty,
                reference: consignmentCode,
                notes: `Consigned to ${consignee.firstName}`,
                createdById: consignorId,
            });
            itemsData.push({
                productId: item.productId,
                quantity: item.quantity,
                unitPrice,
            });
        }
        const [created] = await prisma.$transaction([
            prisma.consignment.create({
                data: {
                    code: consignmentCode,
                    consignorId,
                    consigneeId: data.consigneeId,
                    status: 'ACCEPTED',
                    notes: data.notes,
                    totalQuantity,
                    totalAmount,
                    items: {
                        create: itemsData,
                    },
                },
                include: {
                    items: { include: { product: true } },
                    consignor: { select: { firstName: true, lastName: true, email: true } },
                    consignee: { select: { firstName: true, lastName: true, email: true } },
                },
            }),
            ...productUpdates,
            prisma.stockMovement.createMany({ data: stockMovements }),
            prisma.notification.create({
                data: {
                    userId: data.consigneeId,
                    title: 'New Consignment Dispatched',
                    message: `Consignment (${consignmentCode}) from ${consignor?.firstName || ''} has been dispatched to you`,
                    type: 'INFO',
                },
            }),
        ]);
        return created;
    }
    static async getConsignments(query) {
        const page = Number(query.page) || 1;
        const limit = Number(query.limit) || 100;
        const skip = (page - 1) * limit;
        const where = {};
        if (query.userRole === 'CONSIGNOR') {
            where.consignorId = query.userId;
        }
        else if (query.userRole === 'CONSIGNEE') {
            where.consigneeId = query.userId;
        }
        if (query.status) {
            where.status = query.status;
        }
        const [consignments, total] = await Promise.all([
            prisma.consignment.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
                include: {
                    consignor: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
                    consignee: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
                    items: { include: { product: { include: { categories: true, images: true } } } },
                },
            }),
            prisma.consignment.count({ where }),
        ]);
        return {
            consignments,
            meta: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit),
            },
        };
    }
    static async getConsignmentById(id, userId, userRole) {
        const consignment = await prisma.consignment.findUnique({
            where: { id },
            include: {
                consignor: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
                consignee: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
                items: { include: { product: { include: { categories: true, images: true } } } },
                returns: true,
                payments: true,
            },
        });
        if (!consignment) {
            throw new NotFoundError('Consignment not found');
        }
        if (consignment.consignorId !== userId &&
            consignment.consigneeId !== userId) {
            throw new ForbiddenError('You do not have permission to view this consignment');
        }
        return consignment;
    }
    static async updateConsignmentStatus(id, userId, userRole, status, notes) {
        const consignment = await prisma.consignment.findUnique({
            where: { id },
            include: { items: { include: { product: true } } },
        });
        if (!consignment) {
            throw new NotFoundError('Consignment not found');
        }
        // Only parties to the consignment may update it
        if (consignment.consignorId !== userId && consignment.consigneeId !== userId) {
            throw new ForbiddenError('You are not a party to this consignment');
        }
        // Allowed transitions
        const allowed = TRANSITIONS[consignment.status] || [];
        if (!allowed.includes(status)) {
            throw new BadRequestError(`Cannot transition consignment from ${consignment.status} to ${status}`);
        }
        // Role-permission per transition
        if ((status === 'ACCEPTED' || status === 'REJECTED') && userRole !== 'CONSIGNOR') {
            throw new ForbiddenError('Only the consignor can accept or reject a request');
        }
        if (status === 'ACCEPTED' || status === 'REJECTED') {
            if (consignment.consignorId !== userId) {
                throw new ForbiddenError('Only the assigned consignor can respond to this request');
            }
        }
        if (status === 'COMPLETED') {
            if (userRole !== 'CONSIGNEE' || consignment.consigneeId !== userId) {
                throw new ForbiddenError('Only the consignee can mark this consignment as completed');
            }
        }
        if (consignment.status === status) {
            return consignment;
        }
        const operations = [];
        // Accepting a REQUESTED consignment reserves & deducts stock from the consignor
        if (status === 'ACCEPTED' && consignment.status === 'REQUESTED') {
            for (const item of consignment.items) {
                const product = item.product;
                if (product.status !== 'AVAILABLE') {
                    throw new BadRequestError(`Product ${product.name} is not available for consignment`);
                }
                if (product.quantity < item.quantity) {
                    throw new BadRequestError(`Product ${product.name} has insufficient stock to fulfill request`);
                }
                const newQty = product.quantity - item.quantity;
                operations.push(prisma.product.update({
                    where: { id: product.id },
                    data: {
                        quantity: newQty,
                        status: newQty === 0 ? 'OUT_OF_STOCK' : product.status,
                    },
                }));
                operations.push(prisma.stockMovement.create({
                    data: {
                        productId: product.id,
                        type: 'CONSIGNMENT_OUT',
                        quantity: item.quantity,
                        previousQuantity: product.quantity,
                        newQuantity: newQty,
                        reference: consignment.code,
                        notes: `Consignment request accepted & handed over`,
                        createdById: userId,
                    },
                }));
            }
        }
        operations.push(prisma.consignment.update({
            where: { id },
            data: {
                status,
                ...(notes && { notes }),
            },
            include: {
                items: true,
                consignor: { select: { firstName: true, lastName: true, email: true } },
                consignee: { select: { firstName: true, lastName: true, email: true } },
            },
        }));
        // Notify the other party
        const recipientId = userRole === 'CONSIGNOR' ? consignment.consigneeId : consignment.consignorId;
        operations.push(prisma.notification.create({
            data: {
                userId: recipientId,
                title: `Consignment ${status}`,
                message: `Consignment ${consignment.code} status changed to ${status}`,
                type: status === 'ACCEPTED' ? 'SUCCESS' : 'INFO',
            },
        }));
        const [updated] = await prisma.$transaction(operations);
        return updated;
    }
}
