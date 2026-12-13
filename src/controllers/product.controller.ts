import { Response, NextFunction } from 'express'
import { ProductService } from '../services/product.service.js'
import { sendSuccess } from '../utils/response.js'
import { AuthenticatedRequest } from '../middleware/auth.js'

export class ProductController {
  static async getProducts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const query = { ...req.query } as any

      // Consignors only see their own products; consignees browse the full catalog.
      if (req.user?.role === 'CONSIGNOR') {
        query.consignorId = req.user.userId
      }

      const result = await ProductService.getProducts(query)
      return sendSuccess(res, 'Products retrieved successfully', result.products, 200, result.meta)
    } catch (error) {
      next(error)
    }
  }

  static async getProductById(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const product = await ProductService.getProductById(req.params.id)
      return sendSuccess(res, 'Product details retrieved', product)
    } catch (error) {
      next(error)
    }
  }

  static async createProduct(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      let imageUrl: string | undefined

      if (req.file) {
        imageUrl = `/uploads/${req.file.filename}`
      }

      let categoryIds: string[] | undefined = undefined
      if (req.body.categoryIds) {
        if (Array.isArray(req.body.categoryIds)) {
          categoryIds = req.body.categoryIds
        } else if (typeof req.body.categoryIds === 'string') {
          categoryIds = req.body.categoryIds.split(',').map((id: string) => id.trim()).filter(Boolean)
        }
      } else if (req.body.categoryId) {
        categoryIds = [req.body.categoryId]
      }

      const product = await ProductService.createProduct(req.user!.userId, {
        ...req.body,
        categoryIds,
        quantity: req.body.quantity ? Number(req.body.quantity) : 0,
        unitPrice: Number(req.body.unitPrice),
        imageUrl,
      })

      return sendSuccess(res, 'Product created successfully', product, 201)
    } catch (error) {
      next(error)
    }
  }

  static async updateProduct(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const product = await ProductService.updateProduct(
        req.params.id,
        req.user!.userId,
        {
          ...req.body,
          quantity: req.body.quantity !== undefined ? Number(req.body.quantity) : undefined,
          unitPrice: req.body.unitPrice !== undefined ? Number(req.body.unitPrice) : undefined,
        }
      )
      return sendSuccess(res, 'Product updated successfully', product)
    } catch (error) {
      next(error)
    }
  }

  static async deleteProduct(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await ProductService.deleteProduct(
        req.params.id,
        req.user!.userId
      )
      return sendSuccess(res, result.message)
    } catch (error) {
      next(error)
    }
  }

  static async uploadImage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        return sendSuccess(res, 'No image file uploaded', null, 400)
      }
      const imageUrl = `/uploads/${req.file.filename}`
      const isPrimary = req.body.isPrimary === 'true' || req.body.isPrimary === true

      const image = await ProductService.addProductImage(
        req.params.id,
        imageUrl,
        isPrimary
      )
      return sendSuccess(res, 'Product image uploaded successfully', image, 201)
    } catch (error) {
      next(error)
    }
  }
}
