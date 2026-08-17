import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

import sequelize, { initializeDatabase } from './config/database.js';
import { runMigrations } from './migrations/migrate.js';
import { seedDemoData } from './seeders/demoData.js';

import authRoutes from './routes/auth.routes.js';
import userRoutes from './routes/user.routes.js';
import goldRateRoutes from './routes/goldRate.routes.js';
import purchaseRoutes from './routes/purchase.routes.js';
import portfolioRoutes from './routes/portfolio.routes.js';
import healthRoutes from './routes/health.routes.js';
import adminRoutes from './routes/admin.routes.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 5000;
const NODE_ENV = process.env.NODE_ENV || 'development';
const CORS_ORIGIN = process.env.CORS_ORIGIN || '*';

// Security and Performance Middlewares
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(cors({ origin: CORS_ORIGIN }));
app.use(compression());
app.use(morgan(NODE_ENV === 'development' ? 'dev' : 'combined'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health Check API Routes (Root & API namespace)
app.use('/health', healthRoutes);
app.use('/api/health', healthRoutes);

// Application API Routes
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/rates', goldRateRoutes);
app.use('/api/gold-rates', goldRateRoutes);
app.use('/api/gold-rate', goldRateRoutes);
app.use('/api/gold', goldRateRoutes);
app.use('/api/purchases', purchaseRoutes);
app.use('/api/assets', purchaseRoutes);
app.use('/api/portfolio', portfolioRoutes);
app.use('/api/admin', adminRoutes);

// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    status: 'error',
    message: `Cannot ${req.method} ${req.originalUrl}`,
  });
});

// Global Error Handler
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || err.status || 500;
  console.error('API Error:', err.message || err);
  res.status(statusCode).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

// Initialize Database & Start Server
const startServer = async () => {
  try {
    await initializeDatabase();
    await runMigrations();
    await seedDemoData();
  } catch (error) {
    console.error('Failed to initialize database:', error.message);
  }

  app.listen(PORT, () => {
    console.log(`✨ Gold Tracker Server running on http://localhost:${PORT}`);
  });
};

startServer();
