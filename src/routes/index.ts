import { Router } from 'express'
import authRoutes from './auth.routes.js'
import userRoutes from './user.routes.js'
import categoryRoutes from './category.routes.js'
import productRoutes from './product.routes.js'
import consignmentRoutes from './consignment.routes.js'
import paymentRoutes from './payment.routes.js'
import returnRoutes from './return.routes.js'
import inventoryRoutes from './inventory.routes.js'
import reportRoutes from './report.routes.js'
import notificationRoutes from './notification.routes.js'
import activityLogRoutes from './activityLog.routes.js'

const router = Router()

router.use('/auth', authRoutes)
router.use('/users', userRoutes)
router.use('/categories', categoryRoutes)
router.use('/products', productRoutes)
router.use('/consignments', consignmentRoutes)
router.use('/payments', paymentRoutes)
router.use('/returns', returnRoutes)
router.use('/inventory', inventoryRoutes)
router.use('/reports', reportRoutes)
router.use('/notifications', notificationRoutes)
router.use('/activity-logs', activityLogRoutes)

export default router
