const winston = require('winston');
const WinsonCloudWatch = require('winston-cloudwatch');
const config = require('../config/config');

// Define log levels and colors
const logLevels = {
  error: 0,
  warn: 1,
  info: 2,
  http: 3,
  debug: 4
};

const logColors = {
  error: 'red',
  warn: 'yellow',
  info: 'green',
  http: 'magenta',
  debug: 'white'
};

winston.addColors(logColors);

// Create base logger configuration
const loggerConfig = {
  level: process.env.LOG_LEVEL || 'info',
  levels: logLevels,
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss:ms' }),
    winston.format.errors({ stack: true }),
    winston.format.json(),
    winston.format.printf((info) => {
      const { timestamp, level, message, ...meta } = info;
      return JSON.stringify({
        timestamp,
        level,
        message,
        service: 'aws-microservices-api',
        environment: process.env.NODE_ENV || 'development',
        ...meta
      });
    })
  ),
  transports: []
};

// Console transport for development
if (process.env.NODE_ENV !== 'production') {
  loggerConfig.transports.push(
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize({ all: true }),
        winston.format.simple()
      )
    })
  );
}

// CloudWatch transport for production
if (process.env.NODE_ENV === 'production' && process.env.AWS_REGION) {
  loggerConfig.transports.push(
    new WinsonCloudWatch({
      logGroupName: process.env.CLOUDWATCH_LOG_GROUP || '/aws/ec2/microservices-api',
      logStreamName: () => {
        const date = new Date().toISOString().split('T')[0];
        return `${process.env.INSTANCE_ID || 'local'}-${date}`;
      },
      awsRegion: process.env.AWS_REGION,
      jsonMessage: true,
      retentionInDays: 7
    })
  );
}

// File transport for local development
if (process.env.NODE_ENV !== 'production') {
  loggerConfig.transports.push(
    new winston.transports.File({
      filename: 'logs/error.log',
      level: 'error',
      maxsize: 5242880, // 5MB
      maxFiles: 5
    }),
    new winston.transports.File({
      filename: 'logs/combined.log',
      maxsize: 5242880, // 5MB
      maxFiles: 5
    })
  );
}

const logger = winston.createLogger(loggerConfig);

// Custom logging methods with structured data
const loggingService = {
  // Basic logging methods
  error: (message, meta = {}) => {
    logger.error(message, { ...meta, logType: 'application' });
  },

  warn: (message, meta = {}) => {
    logger.warn(message, { ...meta, logType: 'application' });
  },

  info: (message, meta = {}) => {
    logger.info(message, { ...meta, logType: 'application' });
  },

  debug: (message, meta = {}) => {
    logger.debug(message, { ...meta, logType: 'application' });
  },

  // Business logic logging methods
  logApiRequest: (req, res, responseTime) => {
    logger.info('API Request', {
      logType: 'api_request',
      method: req.method,
      url: req.originalUrl,
      statusCode: res.statusCode,
      responseTime: `${responseTime}ms`,
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      requestId: req.headers['x-request-id'] || 'unknown'
    });
  },

  logFileUpload: (fileInfo, userId = 'anonymous') => {
    logger.info('File Upload', {
      logType: 'file_upload',
      fileName: fileInfo.filename,
      fileSize: fileInfo.size,
      contentType: fileInfo.contentType,
      s3Key: fileInfo.s3Key,
      userId: userId
    });
  },

  logFileProcessing: (fileId, status, processingTime = null) => {
    logger.info('File Processing', {
      logType: 'file_processing',
      fileId: fileId,
      status: status,
      processingTime: processingTime ? `${processingTime}ms` : null
    });
  },

  logDatabaseOperation: (operation, table, recordId, duration) => {
    logger.info('Database Operation', {
      logType: 'database_operation',
      operation: operation,
      table: table,
      recordId: recordId,
      duration: `${duration}ms`
    });
  },

  logError: (error, context = {}) => {
    logger.error('Application Error', {
      logType: 'error',
      errorMessage: error.message,
      errorStack: error.stack,
      errorCode: error.code,
      ...context
    });
  },

  // Performance logging
  logPerformanceMetric: (metricName, value, unit = 'ms', tags = {}) => {
    logger.info('Performance Metric', {
      logType: 'performance_metric',
      metricName: metricName,
      value: value,
      unit: unit,
      ...tags
    });
  }
};

module.exports = loggingService;