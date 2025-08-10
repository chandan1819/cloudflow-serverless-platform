const express = require('express');
const AWS = require('aws-sdk');
const config = require('../config/config');
const { healthMetrics } = require('../middleware/monitoring');

const router = express.Router();

// Configure AWS SDK
AWS.config.update({
  region: config.aws.region,
  accessKeyId: config.aws.accessKeyId,
  secretAccessKey: config.aws.secretAccessKey
});

const s3 = new AWS.S3();
const dynamodb = new AWS.DynamoDB();

/**
 * Basic health check endpoint
 */
router.get('/', healthMetrics, (req, res) => {
  res.json({
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: '1.0.0',
    environment: config.nodeEnv,
    metrics: req.systemMetrics
  });
});

/**
 * Detailed health check with AWS service connectivity
 */
router.get('/detailed', async (req, res) => {
  const healthCheck = {
    success: true,
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    version: '1.0.0',
    environment: config.nodeEnv,
    services: {
      api: { status: 'healthy', message: 'API server is running' },
      s3: { status: 'unknown', message: 'Not checked' },
      dynamodb: { status: 'unknown', message: 'Not checked' }
    }
  };

  // Check S3 connectivity
  try {
    await s3.headBucket({ Bucket: config.aws.s3.bucketName }).promise();
    healthCheck.services.s3 = { 
      status: 'healthy', 
      message: 'S3 bucket accessible',
      bucket: config.aws.s3.bucketName
    };
  } catch (error) {
    healthCheck.services.s3 = { 
      status: 'unhealthy', 
      message: `S3 error: ${error.message}`,
      bucket: config.aws.s3.bucketName
    };
    healthCheck.success = false;
    healthCheck.status = 'degraded';
  }

  // Check DynamoDB connectivity
  try {
    await dynamodb.describeTable({ 
      TableName: config.aws.dynamodb.tableName 
    }).promise();
    healthCheck.services.dynamodb = { 
      status: 'healthy', 
      message: 'DynamoDB table accessible',
      table: config.aws.dynamodb.tableName
    };
  } catch (error) {
    healthCheck.services.dynamodb = { 
      status: 'unhealthy', 
      message: `DynamoDB error: ${error.message}`,
      table: config.aws.dynamodb.tableName
    };
    healthCheck.success = false;
    healthCheck.status = 'degraded';
  }

  const statusCode = healthCheck.success ? 200 : 503;
  res.status(statusCode).json(healthCheck);
});

/**
 * Readiness probe for Kubernetes/container orchestration
 */
router.get('/ready', (req, res) => {
  // Add any readiness checks here (database connections, etc.)
  res.json({
    success: true,
    status: 'ready',
    timestamp: new Date().toISOString()
  });
});

/**
 * Liveness probe for Kubernetes/container orchestration
 */
router.get('/live', (req, res) => {
  res.json({
    success: true,
    status: 'alive',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

module.exports = router;