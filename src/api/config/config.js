require('dotenv').config();

const config = {
  // Server configuration
  port: process.env.PORT || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  
  // AWS configuration
  aws: {
    region: process.env.AWS_REGION || 'us-east-1',
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    
    // S3 configuration
    s3: {
      bucketName: process.env.S3_BUCKET_NAME || 'aws-microservices-storage',
      uploadTimeout: parseInt(process.env.S3_UPLOAD_TIMEOUT) || 60000,
      maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024 // 10MB
    },
    
    // DynamoDB configuration
    dynamodb: {
      tableName: process.env.DYNAMODB_TABLE_NAME || 'file_metadata',
      region: process.env.DYNAMODB_REGION || process.env.AWS_REGION || 'us-east-1'
    },
    
    // Lambda configuration
    lambda: {
      fileProcessorFunction: process.env.FILE_PROCESSOR_FUNCTION_NAME || 'file-processor',
      notificationServiceFunction: process.env.NOTIFICATION_SERVICE_FUNCTION_NAME || 'notification-service'
    }
  },
  
  // CORS configuration
  cors: {
    allowedOrigins: process.env.ALLOWED_ORIGINS?.split(',') || ['*']
  },
  
  // File upload configuration
  upload: {
    allowedMimeTypes: [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'application/pdf',
      'text/plain',
      'application/json'
    ],
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024 // 10MB
  }
};

// Validation
const requiredEnvVars = [];

if (config.nodeEnv === 'production') {
  requiredEnvVars.push(
    'AWS_REGION',
    'S3_BUCKET_NAME',
    'DYNAMODB_TABLE_NAME'
  );
}

const missingEnvVars = requiredEnvVars.filter(envVar => !process.env[envVar]);

if (missingEnvVars.length > 0) {
  console.error('Missing required environment variables:', missingEnvVars);
  if (config.nodeEnv === 'production') {
    process.exit(1);
  }
}

module.exports = config;