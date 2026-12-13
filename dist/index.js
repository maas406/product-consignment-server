import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import fs from 'fs';
import routes from './routes/index.js';
import { errorHandler } from './middleware/errorHandler.js';
import { logger } from './config/logger.js';
import { env } from './config/env.js';
const app = express();
// Directory (relative to the server root) where the built client lives.
// Expected layout:  <server>/<distDirName> = the "dist" build of the client.
const distDirName = process.env.CLIENT_DIST_DIR || 'public';
// Security and utility middleware
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));
// Static folder for uploaded product images
const uploadsPath = path.join(process.cwd(), 'uploads');
app.use('/uploads', express.static(uploadsPath));
// Health check endpoint
app.get('/healthz', (_req, res) => {
    res.status(200).json({
        status: 'ok',
        service: 'Product Consignment Management API',
        timestamp: new Date().toISOString(),
    });
});
// Mount REST API routes first so they always win over the SPA fallback
app.use('/api', routes);
// Serve the built frontend (client/dist copied to <server>/<distDirName>)
const clientDistPath = path.resolve(process.cwd(), distDirName);
console.log(clientDistPath);
if (fs.existsSync(clientDistPath)) {
    logger.info(`Serving frontend from ${clientDistPath}`);
    app.use(express.static(clientDistPath, { index: 'index.html' }));
    // Non-API fallback: return the SPA shell for client-side routes
    app.use((req, res, next) => {
        if (req.method !== 'GET' || req.path.startsWith('/api')) {
            return next();
        }
        res.sendFile(path.join(clientDistPath, 'index.html'));
    });
}
else {
    logger.warn(`Frontend build not found at ${clientDistPath} - API only`);
    app.get('/', (_req, res) => {
        res.status(200).json({
            message: 'Welcome to the Product Consignment Management API',
            timestamp: new Date().toISOString(),
        });
    });
}
// Global Error Handler
app.use(errorHandler);
if (process.env.NODE_ENV !== 'test') {
    app.listen(env.PORT, () => {
        logger.info(`🚀 Product Consignment Server running on port ${env.PORT} in ${env.NODE_ENV} mode`);
    });
}
export default app;
