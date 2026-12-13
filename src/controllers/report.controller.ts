import { Response, NextFunction } from 'express'
import { ReportService } from '../services/report.service.js'
import { sendSuccess } from '../utils/response.js'
import { AuthenticatedRequest } from '../middleware/auth.js'

export class ReportController {
  static async getDashboard(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const data = await ReportService.getDashboard(req.user!.userId, req.user!.role)
      return sendSuccess(res, 'Dashboard metrics retrieved', data)
    } catch (error) {
      next(error)
    }
  }

  static async getConsignmentReport(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { status, startDate, endDate } = req.query as {
        status?: string
        startDate?: string
        endDate?: string
      }
      const data = await ReportService.getConsignmentReport(
        req.user!.userId,
        req.user!.role,
        status,
        startDate,
        endDate
      )
      return sendSuccess(res, 'Consignment report generated', data)
    } catch (error) {
      next(error)
    }
  }

  static async getPaymentsReport(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { startDate, endDate } = req.query as { startDate?: string; endDate?: string }
      const data = await ReportService.getPaymentsReport(
        req.user!.userId,
        req.user!.role,
        startDate,
        endDate
      )
      return sendSuccess(res, 'Payments report generated', data)
    } catch (error) {
      next(error)
    }
  }
}