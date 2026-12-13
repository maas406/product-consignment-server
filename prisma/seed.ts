import { PrismaClient, Prisma, Role } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  const password = await bcrypt.hash('Admin@123', 10)

  const consignor = await prisma.user.upsert({
    where: { email: 'consignor@demo.com' },
    update: {},
    create: {
      firstName: 'Ada',
      lastName: 'Okafor',
      email: 'consignor@demo.com',
      phone: '08030000001',
      password,
      role: Role.CONSIGNOR,
      isVerified: true,
      profile: {
        create: {
          gender: 'FEMALE',
          address: '12 Awolowo Road, Ikeja',
          city: 'Lagos',
          state: 'Lagos',
          bankName: 'GTBank',
          accountNumber: '0123456789',
          accountName: 'Ada Okafor',
        },
      },
    },
  })

  const consignee = await prisma.user.upsert({
    where: { email: 'consignee@demo.com' },
    update: {},
    create: {
      firstName: 'Tunde',
      lastName: 'Bakare',
      email: 'consignee@demo.com',
      phone: '08030000002',
      password,
      role: Role.CONSIGNEE,
      isVerified: true,
      profile: {
        create: {
          gender: 'MALE',
          address: '5 Bode Thomas Street, Surulere',
          city: 'Lagos',
          state: 'Lagos',
        },
      },
    },
  })

  const category = await prisma.category.upsert({
    where: { name: 'Fashion' },
    update: {},
    create: { name: 'Fashion', description: 'Clothing and accessories' },
  })

  const existingProduct = await prisma.product.findUnique({
    where: { sku: 'WATCH-001' },
  })

  let product
  if (!existingProduct) {
    product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          consignorId: consignor.id,
          categories: { connect: { id: category.id } },
          name: 'Premium Men\'s Wrist Watch',
          description: 'Stainless steel chronograph with genuine leather strap.',
          sku: 'WATCH-001',
          quantity: 20,
          unitPrice: new Prisma.Decimal('250.00'),
          status: 'AVAILABLE',
        },
      })

      await tx.stockMovement.create({
        data: {
          productId: created.id,
          type: 'RESTOCK',
          quantity: 20,
          previousQuantity: 0,
          newQuantity: 20,
          reference: 'SEED-INITIAL',
          notes: 'Initial seed stock on hand',
          createdById: consignor.id,
        },
      })

      return created
    })

    const existingConsignment = await prisma.consignment.findUnique({
      where: { code: 'CSG-1001' },
    })

    if (!existingConsignment) {
      await prisma.consignment.create({
        data: {
          code: 'CSG-1001',
          consignorId: consignor.id,
          consigneeId: consignee.id,
          status: 'REQUESTED',
          notes: 'Seed request for store shelf stock.',
          totalQuantity: 10,
          totalAmount: new Prisma.Decimal('2500.00'),
          items: {
            create: {
              productId: product.id,
              quantity: 10,
              quantityReturned: 0,
              unitPrice: new Prisma.Decimal('250.00'),
            },
          },
        },
      })
    }
  }

  console.log('Seed complete:')
  console.log(`  Consignor: consignor@demo.com / Admin@123 (${consignor.id})`)
  console.log(`  Consignee: consignee@demo.com / Admin@123 (${consignee.id})`)
  console.log(`  Category: Fashion (${category.id})`)
  if (product) {
    console.log(`  Product: Premium Men's Wrist Watch (${product.id}) qty=20 @ ₦250.00`)
    console.log('  Consignment: CSG-1001 (REQUESTED) 10 x ₦250.00')
  } else {
    console.log('  Product/consignment already existed - skipped')
  }
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })