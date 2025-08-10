const AWS = require('aws-sdk');
const { v4: uuidv4 } = require('uuid');
const config = require('../config/config');
const { ApiError } = require('../middleware/errorHandler');
const loggingService = require('./loggingService');
const metricsService = require('./metricsService');

// Configure AWS SDK
AWS.config.update({
  region: config.aws.dynamodb.region,
  accessKeyId: config.aws.accessKeyId,
  secretAccessKey: config.aws.secretAccessKey
});

const dynamodb = new AWS.DynamoDB.DocumentClient({
  apiVersion: '2012-08-10'
});

class DynamoService {
  constructor() {
    this.tableName = config.aws.dynamodb.tableName;
  }

  /**
   * Create file metadata record
   * @param {Object} metadata - File metadata object
   * @returns {Promise<Object>} Created metadata record
   */
  async createFileMetadata(metadata) {
    const startTime = Date.now();
    try {
      const timestamp = Date.now();
      const item = {
        fileId: metadata.fileId || uuidv4(),
        version: 1,
        filename: metadata.filename,
        uploadTimestamp: timestamp,
        fileSize: metadata.fileSize,
        contentType: metadata.contentType,
        processingStatus: 'pending',
        s3Key: metadata.s3Key,
        metadata: metadata.metadata || {},
        createdAt: timestamp,
        updatedAt: timestamp,
        ttl: Math.floor((timestamp + (30 * 24 * 60 * 60 * 1000)) / 1000) // 30 days TTL
      };

      const params = {
        TableName: this.tableName,
        Item: item,
        ConditionExpression: 'attribute_not_exists(fileId)'
      };

      await dynamodb.put(params).promise();
      
      const duration = Date.now() - startTime;
      loggingService.logDatabaseOperation('CREATE', this.tableName, item.fileId, duration);
      await metricsService.recordDatabaseOperation('CREATE', this.tableName, duration, true);
      
      return item;
    } catch (error) {
      const duration = Date.now() - startTime;
      loggingService.logError(error, { operation: 'CREATE', table: this.tableName, duration });
      await metricsService.recordDatabaseOperation('CREATE', this.tableName, duration, false);
      
      if (error.code === 'ConditionalCheckFailedException') {
        throw new ApiError('File metadata already exists', 409, 'METADATA_EXISTS');
      }
      console.error('DynamoDB create error:', error);
      throw new ApiError(
        `Failed to create file metadata: ${error.message}`,
        500,
        'DYNAMODB_CREATE_ERROR'
      );
    }
  }

  /**
   * Get file metadata by ID
   * @param {string} fileId - File identifier
   * @param {number} version - Version number (optional)
   * @returns {Promise<Object>} File metadata
   */
  async getFileMetadata(fileId, version = null) {
    try {
      const params = {
        TableName: this.tableName,
        Key: { fileId }
      };

      if (version) {
        params.Key.version = version;
      }

      const result = await dynamodb.get(params).promise();
      
      if (!result.Item) {
        throw new ApiError('File metadata not found', 404, 'METADATA_NOT_FOUND');
      }

      return result.Item;
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      console.error('DynamoDB get error:', error);
      throw new ApiError(
        `Failed to get file metadata: ${error.message}`,
        500,
        'DYNAMODB_GET_ERROR'
      );
    }
  }

  /**
   * Update file metadata
   * @param {string} fileId - File identifier
   * @param {Object} updates - Fields to update
   * @returns {Promise<Object>} Updated metadata
   */
  async updateFileMetadata(fileId, updates) {
    try {
      const timestamp = Date.now();
      
      // Build update expression dynamically
      const updateExpressions = [];
      const expressionAttributeNames = {};
      const expressionAttributeValues = {};
      
      Object.keys(updates).forEach((key, index) => {
        const attrName = `#attr${index}`;
        const attrValue = `:val${index}`;
        
        updateExpressions.push(`${attrName} = ${attrValue}`);
        expressionAttributeNames[attrName] = key;
        expressionAttributeValues[attrValue] = updates[key];
      });

      // Always update the updatedAt timestamp
      updateExpressions.push('#updatedAt = :updatedAt');
      expressionAttributeNames['#updatedAt'] = 'updatedAt';
      expressionAttributeValues[':updatedAt'] = timestamp;

      const params = {
        TableName: this.tableName,
        Key: { fileId },
        UpdateExpression: `SET ${updateExpressions.join(', ')}`,
        ExpressionAttributeNames: expressionAttributeNames,
        ExpressionAttributeValues: expressionAttributeValues,
        ConditionExpression: 'attribute_exists(fileId)',
        ReturnValues: 'ALL_NEW'
      };

      const result = await dynamodb.update(params).promise();
      return result.Attributes;
    } catch (error) {
      if (error.code === 'ConditionalCheckFailedException') {
        throw new ApiError('File metadata not found', 404, 'METADATA_NOT_FOUND');
      }
      console.error('DynamoDB update error:', error);
      throw new ApiError(
        `Failed to update file metadata: ${error.message}`,
        500,
        'DYNAMODB_UPDATE_ERROR'
      );
    }
  }

  /**
   * Delete file metadata
   * @param {string} fileId - File identifier
   * @returns {Promise<void>}
   */
  async deleteFileMetadata(fileId) {
    try {
      const params = {
        TableName: this.tableName,
        Key: { fileId },
        ConditionExpression: 'attribute_exists(fileId)'
      };

      await dynamodb.delete(params).promise();
    } catch (error) {
      if (error.code === 'ConditionalCheckFailedException') {
        throw new ApiError('File metadata not found', 404, 'METADATA_NOT_FOUND');
      }
      console.error('DynamoDB delete error:', error);
      throw new ApiError(
        `Failed to delete file metadata: ${error.message}`,
        500,
        'DYNAMODB_DELETE_ERROR'
      );
    }
  }

  /**
   * List file metadata with pagination and filtering
   * @param {Object} options - Query options
   * @returns {Promise<Object>} List of metadata records with pagination
   */
  async listFileMetadata(options = {}) {
    try {
      const {
        limit = 10,
        lastEvaluatedKey = null,
        status = null,
        startDate = null,
        endDate = null
      } = options;

      const params = {
        TableName: this.tableName,
        Limit: limit
      };

      if (lastEvaluatedKey) {
        params.ExclusiveStartKey = lastEvaluatedKey;
      }

      // Add filter expressions if provided
      const filterExpressions = [];
      const expressionAttributeNames = {};
      const expressionAttributeValues = {};

      if (status) {
        filterExpressions.push('#status = :status');
        expressionAttributeNames['#status'] = 'processingStatus';
        expressionAttributeValues[':status'] = status;
      }

      if (startDate) {
        filterExpressions.push('#uploadTimestamp >= :startDate');
        expressionAttributeNames['#uploadTimestamp'] = 'uploadTimestamp';
        expressionAttributeValues[':startDate'] = startDate;
      }

      if (endDate) {
        filterExpressions.push('#uploadTimestamp <= :endDate');
        expressionAttributeNames['#uploadTimestamp'] = 'uploadTimestamp';
        expressionAttributeValues[':endDate'] = endDate;
      }

      if (filterExpressions.length > 0) {
        params.FilterExpression = filterExpressions.join(' AND ');
        params.ExpressionAttributeNames = expressionAttributeNames;
        params.ExpressionAttributeValues = expressionAttributeValues;
      }

      const result = await dynamodb.scan(params).promise();
      
      return {
        items: result.Items || [],
        lastEvaluatedKey: result.LastEvaluatedKey,
        count: result.Count,
        scannedCount: result.ScannedCount
      };
    } catch (error) {
      console.error('DynamoDB list error:', error);
      throw new ApiError(
        `Failed to list file metadata: ${error.message}`,
        500,
        'DYNAMODB_LIST_ERROR'
      );
    }
  }

  /**
   * Query files by processing status
   * @param {string} status - Processing status
   * @param {Object} options - Query options
   * @returns {Promise<Object>} List of files with specified status
   */
  async getFilesByStatus(status, options = {}) {
    try {
      const { limit = 10, lastEvaluatedKey = null } = options;

      // Note: This would require a GSI on processingStatus in a real implementation
      // For now, we'll use scan with filter
      const params = {
        TableName: this.tableName,
        FilterExpression: '#status = :status',
        ExpressionAttributeNames: {
          '#status': 'processingStatus'
        },
        ExpressionAttributeValues: {
          ':status': status
        },
        Limit: limit
      };

      if (lastEvaluatedKey) {
        params.ExclusiveStartKey = lastEvaluatedKey;
      }

      const result = await dynamodb.scan(params).promise();
      
      return {
        items: result.Items || [],
        lastEvaluatedKey: result.LastEvaluatedKey,
        count: result.Count
      };
    } catch (error) {
      console.error('DynamoDB query by status error:', error);
      throw new ApiError(
        `Failed to query files by status: ${error.message}`,
        500,
        'DYNAMODB_QUERY_ERROR'
      );
    }
  }

  /**
   * Batch get multiple file metadata records
   * @param {Array<string>} fileIds - Array of file IDs
   * @returns {Promise<Array>} Array of metadata records
   */
  async batchGetFileMetadata(fileIds) {
    try {
      if (!fileIds || fileIds.length === 0) {
        return [];
      }

      // DynamoDB batch get has a limit of 100 items
      const chunks = [];
      for (let i = 0; i < fileIds.length; i += 100) {
        chunks.push(fileIds.slice(i, i + 100));
      }

      const results = [];
      
      for (const chunk of chunks) {
        const params = {
          RequestItems: {
            [this.tableName]: {
              Keys: chunk.map(fileId => ({ fileId }))
            }
          }
        };

        const result = await dynamodb.batchGet(params).promise();
        if (result.Responses && result.Responses[this.tableName]) {
          results.push(...result.Responses[this.tableName]);
        }
      }

      return results;
    } catch (error) {
      console.error('DynamoDB batch get error:', error);
      throw new ApiError(
        `Failed to batch get file metadata: ${error.message}`,
        500,
        'DYNAMODB_BATCH_GET_ERROR'
      );
    }
  }
}

module.exports = new DynamoService();