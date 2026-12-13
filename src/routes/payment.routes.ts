import { Router } from 'express'
import { PaymentController } from '../controllers/payment.controller.js'
import { authenticate, authorize } from '../middleware/auth.js'
import { validateRequest } from '../middleware/validate.js'
import { createPaymentSchema } from '../validators/payment.validator.js'

const router = Router()

router.use(authenticate)

router.get('/', PaymentController.getPayments)
router.get('/summary', PaymentController.getSummary)
router.post(
  '/',
  authorize('CONSIGNOR'),
  validateRequest(createPaymentSchema),
  PaymentController.createPayment
)

export default router