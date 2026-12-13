import { Router } from 'express';
import { ReportController } from '../controllers/report.controller.js';
import { authenticate } from '../middleware/auth.js';
const router = Router();
router.use(authenticate);
router.get('/dashboard', ReportController.getDashboard);
router.get('/consignments', ReportController.getConsignmentReport);
router.get('/payments', ReportController.getPaymentsReport);
export default router;
