import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { pool } from './config/db.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import authRoutes from './modules/auth/auth.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import facultyRoutes from './modules/faculty/faculty.routes.js';
import ingestionRoutes from './modules/ingestion/ingestion.routes.js';
import allocationRoutes from './modules/allocation/allocation.routes.js';
import snapshotsRoutes from './modules/admin/snapshots.routes.js';
import exportsRoutes from './modules/exports/exports.routes.js';
import publicRoutes from './modules/public/public.routes.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Health & DB check
  app.get('/api/v1/health', async (_req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT current_database() AS database,
                (SELECT COUNT(*)::int FROM rooms) AS rooms_count,
                (SELECT COUNT(*)::int FROM users) AS users_count,
                (SELECT COUNT(*)::int FROM students) AS students_count`
      );
      res.json({
        status: 'ok',
        service: 'ExamSeatX API',
        environment: env.NODE_ENV,
        timestamp: new Date().toISOString(),
        db: rows[0],
      });
    } catch (err) {
      res.status(503).json({
        status: 'degraded',
        service: 'ExamSeatX API',
        error: 'Database connectivity check failed.',
      });
    }
  });

  // All ExamSeatX API routes
  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/admin', adminRoutes);
  app.use('/api/v1/admin', ingestionRoutes);
  app.use('/api/v1/admin', allocationRoutes);
  app.use('/api/v1/admin', snapshotsRoutes);
  app.use('/api/v1/admin', exportsRoutes);
  app.use('/api/v1/faculty', facultyRoutes);
  app.use('/api/v1/public', publicRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
