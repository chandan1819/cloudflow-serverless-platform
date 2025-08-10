const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
require('dotenv').config();

const config = require('./config/config');
const healthRoutes = require('./routes/health');
const apiRoutes = require('./routes/api');
const monitoringRoutes = require('./routes/monitoring');
const systemRoutes = require('./routes/system');
const lambdaRoutes = require('./routes/lambda');
const loggingService = require('./services/loggingService');
const metricsService = require('./services/metricsService');
const alertingService = require('./services/alertingService');
const { requestTracking, requestLogging, errorLogging } = require('./middleware/monitoring');

const app = express();

// Security middleware
app.use(helmet());

// CORS configuration
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
  credentials: true
}));

// Compression middleware
app.use(compression());

// Request tracking middleware
app.use(requestTracking);

// Logging middleware
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(requestLogging);

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check routes
app.use('/health', healthRoutes);

// API routes
app.use('/api', apiRoutes);
app.use('/api/monitoring', monitoringRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/lambda', lambdaRoutes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'AWS Microservices Platform API',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Endpoint not found'
    },
    timestamp: new Date().toISOString()
  });
});

// Error logging middleware
app.use(errorLogging);

// Global error handler
app.use((err, req, res, next) => {
  res.status(err.status || 500).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_SERVER_ERROR',
      message: process.env.NODE_ENV === 'production' 
        ? 'Internal server error' 
        : err.message
    },
    timestamp: new Date().toISOString(),
    requestId: req.requestId
  });
});

const PORT = config.port;

app.listen(PORT, () => {
  loggingService.info('Server started', {
    port: PORT,
    environment: process.env.NODE_ENV || 'development',
    nodeVersion: process.version,
    pid: process.pid
  });
  
  // Start system metrics collection
  metricsService.startSystemMetricsCollection();
  
  console.log(`Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});

module.exports = app;