const AWS = require('aws-sdk');
const { v4: uuidv4 } = require('uuid');
const config = require('../config/config');
const { ApiError } = require('../middleware/errorHandler');
const retryService = require('./retryService');

// Configure AWS SDK
AWS.config.update({
  region: config.aws.region,
  accessKeyId: config.aws.accessKeyId,
  secretAccessKey: config.aws.secretAccessKey
});

const s3 = new AWS.S3({
  apiVersion: '2006-03-01',
  signatureVersion: 'v4'
});

class S3Service {
  /**
   * Upload file to S3 bucket
   * @param {Buffer} fileBuffer - File buffer
   * @param {string} filename - Original filename
   * @param {string} contentType - File MIME type
   * @param {string} fileId - Unique file identifier
   * @returns {Promise<Object>} Upload result
   */
  async uploadFile(fileBuffer, filename, contentType, fileId) {
    try {
      const key = `uploads/${fileId}/${filename}`;
      
      const uploadParams = {
        Bucket: config.aws.s3.bucketName,
        Key: key,
        Body: fileBuffer,
        ContentType: contentType,
        Metadata: {
          'original-filename': filename,
          'file-id': fileId,
          'upload-timestamp': Date.now().toString()
        },
        ServerSideEncryption: 'AES256'
      };

      const result = await retryService.executeWithRetry(
        () => s3.upload(uploadParams).promise(),
        { maxRetries: 3 }
      );
      
      return {
        s3Key: key,
        location: result.Location,
        etag: result.ETag,
        bucket: config.aws.s3.bucketName
      };
    } catch (error) {
      console.error('S3 upload error:', error);
      throw new ApiError(
        `Failed to upload file to S3: ${error.message}`,
        500,
        'S3_UPLOAD_ERROR'
      );
    }
  }

  /**
   * Generate presigned URL for file upload
   * @param {string} filename - Original filename
   * @param {string} contentType - File MIME type
   * @param {string} fileId - Unique file identifier
   * @param {number} expiresIn - URL expiration time in seconds
   * @returns {Promise<Object>} Presigned URL data
   */
  async generatePresignedUploadUrl(filename, contentType, fileId, expiresIn = 3600) {
    try {
      const key = `uploads/${fileId}/${filename}`;
      
      const params = {
        Bucket: config.aws.s3.bucketName,
        Key: key,
        ContentType: contentType,
        Expires: expiresIn,
        Metadata: {
          'original-filename': filename,
          'file-id': fileId,
          'upload-timestamp': Date.now().toString()
        }
      };

      const uploadUrl = await s3.getSignedUrlPromise('putObject', params);
      
      return {
        uploadUrl,
        s3Key: key,
        expiresIn,
        fileId
      };
    } catch (error) {
      console.error('S3 presigned URL error:', error);
      throw new ApiError(
        `Failed to generate presigned URL: ${error.message}`,
        500,
        'S3_PRESIGNED_URL_ERROR'
      );
    }
  }

  /**
   * Generate presigned URL for file download
   * @param {string} s3Key - S3 object key
   * @param {number} expiresIn - URL expiration time in seconds
   * @returns {Promise<string>} Presigned download URL
   */
  async generatePresignedDownloadUrl(s3Key, expiresIn = 3600) {
    try {
      const params = {
        Bucket: config.aws.s3.bucketName,
        Key: s3Key,
        Expires: expiresIn
      };

      return await s3.getSignedUrlPromise('getObject', params);
    } catch (error) {
      console.error('S3 download URL error:', error);
      throw new ApiError(
        `Failed to generate download URL: ${error.message}`,
        500,
        'S3_DOWNLOAD_URL_ERROR'
      );
    }
  }

  /**
   * Get file metadata from S3
   * @param {string} s3Key - S3 object key
   * @returns {Promise<Object>} File metadata
   */
  async getFileMetadata(s3Key) {
    try {
      const params = {
        Bucket: config.aws.s3.bucketName,
        Key: s3Key
      };

      const result = await s3.headObject(params).promise();
      
      return {
        contentType: result.ContentType,
        contentLength: result.ContentLength,
        lastModified: result.LastModified,
        etag: result.ETag,
        metadata: result.Metadata
      };
    } catch (error) {
      if (error.code === 'NotFound') {
        throw new ApiError('File not found in S3', 404, 'FILE_NOT_FOUND');
      }
      console.error('S3 metadata error:', error);
      throw new ApiError(
        `Failed to get file metadata: ${error.message}`,
        500,
        'S3_METADATA_ERROR'
      );
    }
  }

  /**
   * Delete file from S3
   * @param {string} s3Key - S3 object key
   * @returns {Promise<void>}
   */
  async deleteFile(s3Key) {
    try {
      const params = {
        Bucket: config.aws.s3.bucketName,
        Key: s3Key
      };

      await s3.deleteObject(params).promise();
    } catch (error) {
      console.error('S3 delete error:', error);
      throw new ApiError(
        `Failed to delete file from S3: ${error.message}`,
        500,
        'S3_DELETE_ERROR'
      );
    }
  }

  /**
   * List files in S3 bucket with pagination
   * @param {string} prefix - Key prefix to filter objects
   * @param {string} continuationToken - Token for pagination
   * @param {number} maxKeys - Maximum number of keys to return
   * @returns {Promise<Object>} List of files with pagination info
   */
  async listFiles(prefix = 'uploads/', continuationToken = null, maxKeys = 100) {
    try {
      const params = {
        Bucket: config.aws.s3.bucketName,
        Prefix: prefix,
        MaxKeys: maxKeys
      };

      if (continuationToken) {
        params.ContinuationToken = continuationToken;
      }

      const result = await s3.listObjectsV2(params).promise();
      
      return {
        files: result.Contents || [],
        isTruncated: result.IsTruncated,
        nextContinuationToken: result.NextContinuationToken,
        keyCount: result.KeyCount
      };
    } catch (error) {
      console.error('S3 list error:', error);
      throw new ApiError(
        `Failed to list files from S3: ${error.message}`,
        500,
        'S3_LIST_ERROR'
      );
    }
  }

  /**
   * Copy file within S3 bucket
   * @param {string} sourceKey - Source object key
   * @param {string} destinationKey - Destination object key
   * @returns {Promise<Object>} Copy result
   */
  async copyFile(sourceKey, destinationKey) {
    try {
      const params = {
        Bucket: config.aws.s3.bucketName,
        CopySource: `${config.aws.s3.bucketName}/${sourceKey}`,
        Key: destinationKey
      };

      const result = await s3.copyObject(params).promise();
      
      return {
        etag: result.ETag,
        copySourceVersionId: result.CopySourceVersionId
      };
    } catch (error) {
      console.error('S3 copy error:', error);
      throw new ApiError(
        `Failed to copy file in S3: ${error.message}`,
        500,
        'S3_COPY_ERROR'
      );
    }
  }
}

module.exports = new S3Service();