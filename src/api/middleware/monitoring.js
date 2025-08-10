const loggingService = require('../services/loggingService');
const metricsService = require('../services/metricsService');

/**
 * Middleware to add request ID and timing
 */
const requestTracking = (req, res, next) => {
  // Add request ID if not present
  req.requestId = req.headers['x-request-id'] || require('uuid').v4();
  res.setHeader('X-Request-ID', req.requestId);
  
  // Add request start time
  req.startTime = Date.now();
  
  next();
};

/**
 * Middleware to log requests and record metrics
 */
const requestLogging = (req, res, next) => {
  // Override res.end to capture response details
  const originalEnd = res.end;
  
  res.end = function(chunk, encoding) {
    const responseTime = Date.now() - req.startTime;
    
    // Log the request
    loggingService.logApiRequest(req, res, responseTime);
    
    // Record metrics
    const endpoint = req.route ? req.route.path : req.path;
    metricsService.recordApiRequest(
      req.method,
      endpoint,
      res.statusCode,
      responseTime
    ).catch(err => {
      console.error('Failed to record API metrics:', err);
    });
    
    // Call original end method
    originalEnd.call(this, chunk, encoding);
  };
  
  next();
};

/**
 * Error logging middleware
 */
const errorLogging = (err, req, res, next) => {
  // Log the error with context
  loggingService.logError(err, {
    requestId: req.requestId,
    method: req.method,
    url: req.originalUrl,
    userAgent: req.get('User-Agent'),
    ip: req.ip
  });
  
  // Record error metric
  const endpoint = req.route ? req.route.path : req.path;
  metricsService.recordApiRequest(
    req.method,
    endpoint,
    err.status || 500,
    Date.now() - req.startTime
  ).catch(metricsErr => {
    console.error('Failed to record error metrics:', metricsErr);
  });
  
  next(err);
};

/**
 * Health check metrics middleware
 */
const healthMetrics = async (req, res, next) => {
  try {
    // Record health check metric
    await metricsService.putMetric('HealthChecks', 1, 'Count');
    
    // Add system metrics to health check response
    const memUsage = process.memoryUsage();
    const uptime = process.uptime();
    
    req.systemMetrics = {
      memory: {
        heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024), // MB
        heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024), // MB
        rss: Math.round(memUsage.rss / 1024 / 1024) // MB
      },
      uptime: Math.round(uptime),
      timestamp: new Date().toISOString()
    };
    
    next();
  } catch (error) {
    console.error('Failed to record health metrics:', error);
    next();
  }
};

/**
 * Performance monitoring decorator for async functions
 */
const monitorPerformance = (operationName, tags = {}) => {
  return (target, propertyName, descriptor) => {
    const method = descriptor.value;
    
    descriptor.value = async function(...args) {
      const startTime = Date.now();
      
      try {
        const result = await method.apply(this, args);
        const duration = Date.now() - startTime;
        
        // Log performance metric
        loggingService.logPerformanceMetric(operationName, duration, 'ms', tags);
        
        // Record CloudWatch metric
        await metricsService.recordBusinessMetric(
          `${operationName}Duration`,
          duration,
          'Milliseconds',
          tags
        );
        
        return result;
      } catch (error) {
        const duration = Date.now() - startTime;
        
        // Log error with performance context
        loggingService.logError(error, {
          operation: operationName,
          duration: duration,
          ...tags
        });
        
        throw error;
      }
    };
    
    return descriptor;
  };
};

/**
 * Function wrapper for performance monitoring
 */
const wrapWithMonitoring = (fn, operationName, tags = {}) => {
  return async (...args) => {
    const startTime = Date.now();
    
    try {
      const result = await fn(...args);
      const duration = Date.now() - startTime;
      
      // Log performance metric
      loggingService.logPerformanceMetric(operationName, duration, 'ms', tags);
      
      // Record CloudWatch metric
      await metricsService.recordBusinessMetric(
        `${operationName}Duration`,
        duration,
        'Milliseconds',
        tags
      );
      
      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      
      // Log error with performance context
      loggingService.logError(error, {
        operation: operationName,
        duration: duration,
        ...tags
      });
      
      throw error;
    }
  };
};

module.exports = {
  requestTracking,
  requestLogging,
  errorLogging,
  healthMetrics,
  monitorPerformance,
  wrapWithMonitoring
};