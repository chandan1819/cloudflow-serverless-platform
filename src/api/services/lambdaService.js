const AWS = require('aws-sdk');
const config = require('../config/config');
const { ApiError } = require('../middleware/errorHandler');

// Configure AWS SDK
AWS.config.update({
  region: config.aws.region,
  accessKeyId: config.aws.accessKeyId,
  secretAccessKey: config.aws.secretAccessKey
});

const lambda = new AWS.Lambda({
  apiVersion: '2015-03-31'
});

class LambdaService {
  /**
   * Invoke file processor Lambda function
   * @param {Object} payload - Processing payload
   * @returns {Promise<Object>} Lambda invocation result
   */
  async invokeFileProcessor(payload) {
    try {
      const params = {
        FunctionName: config.aws.lambda.fileProcessorFunction,
        InvocationType: 'Event', // Asynchronous invocation
        Payload: JSON.stringify(payload)
      };

      const result = await lambda.invoke(params).promise();
      
      return {
        statusCode: result.StatusCode,
        executedVersion: result.ExecutedVersion,
        payload: result.Payload ? JSON.parse(result.Payload) : null
      };
    } catch (error) {
      console.error('Lambda file processor invocation error:', error);
      throw new ApiError(
        `Failed to invoke file processor: ${error.message}`,
        500,
        'LAMBDA_INVOCATION_ERROR'
      );
    }
  }

  /**
   * Invoke notification service Lambda function
   * @param {Object} payload - Notification payload
   * @returns {Promise<Object>} Lambda invocation result
   */
  async invokeNotificationService(payload) {
    try {
      const params = {
        FunctionName: config.aws.lambda.notificationServiceFunction,
        InvocationType: 'Event', // Asynchronous invocation
        Payload: JSON.stringify(payload)
      };

      const result = await lambda.invoke(params).promise();
      
      return {
        statusCode: result.StatusCode,
        executedVersion: result.ExecutedVersion,
        payload: result.Payload ? JSON.parse(result.Payload) : null
      };
    } catch (error) {
      console.error('Lambda notification service invocation error:', error);
      throw new ApiError(
        `Failed to invoke notification service: ${error.message}`,
        500,
        'LAMBDA_INVOCATION_ERROR'
      );
    }
  }

  /**
   * Invoke Lambda function synchronously
   * @param {string} functionName - Lambda function name
   * @param {Object} payload - Function payload
   * @returns {Promise<Object>} Lambda invocation result
   */
  async invokeSynchronous(functionName, payload) {
    try {
      const params = {
        FunctionName: functionName,
        InvocationType: 'RequestResponse', // Synchronous invocation
        Payload: JSON.stringify(payload)
      };

      const result = await lambda.invoke(params).promise();
      
      if (result.FunctionError) {
        throw new ApiError(
          `Lambda function error: ${result.FunctionError}`,
          500,
          'LAMBDA_FUNCTION_ERROR'
        );
      }
      
      return {
        statusCode: result.StatusCode,
        executedVersion: result.ExecutedVersion,
        payload: result.Payload ? JSON.parse(result.Payload) : null
      };
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      console.error('Lambda synchronous invocation error:', error);
      throw new ApiError(
        `Failed to invoke Lambda function: ${error.message}`,
        500,
        'LAMBDA_INVOCATION_ERROR'
      );
    }
  }

  /**
   * Get Lambda function configuration
   * @param {string} functionName - Lambda function name
   * @returns {Promise<Object>} Function configuration
   */
  async getFunctionConfiguration(functionName) {
    try {
      const params = {
        FunctionName: functionName
      };

      const result = await lambda.getFunctionConfiguration(params).promise();
      
      return {
        functionName: result.FunctionName,
        functionArn: result.FunctionArn,
        runtime: result.Runtime,
        handler: result.Handler,
        codeSize: result.CodeSize,
        description: result.Description,
        timeout: result.Timeout,
        memorySize: result.MemorySize,
        lastModified: result.LastModified,
        state: result.State
      };
    } catch (error) {
      console.error('Lambda get configuration error:', error);
      throw new ApiError(
        `Failed to get Lambda function configuration: ${error.message}`,
        500,
        'LAMBDA_CONFIG_ERROR'
      );
    }
  }

  /**
   * Create file processing job payload
   * @param {string} fileId - File identifier
   * @param {string} s3Key - S3 object key
   * @param {string} processingType - Type of processing
   * @param {Object} options - Processing options
   * @returns {Object} Processing payload
   */
  createFileProcessingPayload(fileId, s3Key, processingType, options = {}) {
    return {
      fileId,
      s3Key,
      bucket: config.aws.s3.bucketName,
      processingType,
      options,
      timestamp: Date.now(),
      requestId: require('uuid').v4()
    };
  }

  /**
   * Create notification payload
   * @param {string} type - Notification type
   * @param {Object} data - Notification data
   * @param {Array} recipients - Notification recipients
   * @returns {Object} Notification payload
   */
  createNotificationPayload(type, data, recipients = []) {
    return {
      type,
      data,
      recipients,
      timestamp: Date.now(),
      requestId: require('uuid').v4()
    };
  }
}

module.exports = new LambdaService();