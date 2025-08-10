const express = require('express');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const Joi = require('joi');

const config = require('../config/config');
const { validate, schemas } = require('../middleware/validation');
const { ApiError } = require('../middleware/errorHandler');
const s3Service = require('../services/s3Service');
const dynamoService = require('../services/dynamoService');
const lambdaService = require('../services/lambdaService');
const { sanitizeFileMetadata, isValidMimeType } = require('../utils/sanitizer');
const loggingService = require('../services/loggingService');
const metricsService = require('../services/metricsService');

const router = express.Router();

// Configure multer for file uploads (memory storage for S3 upload)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.upload.maxFileSize
  },
  fileFilter: (req, file, cb) => {
    if (isValidMimeType(file.mimetype, config.upload.allowedMimeTypes)) {
      cb(null, true);
    } else {
      cb(new Error(`File type ${file.mimetype} not allowed`), false);
    }
  }
});



/**
 * GET /api/files - List uploaded files
 * Requirements: 2.2, 4.1
 */
router.get('/files', 
  validate(schemas.pagination.keys({
    status: Joi.string().valid('pending', 'processing', 'completed', 'failed').optional()
  }), 'query'),
  async (req, res, next) => {
    try {
      const { page, limit, status } = req.query;
      
      // Calculate pagination offset
      const offset = (page - 1) * limit;
      
      // Query DynamoDB for file metadata
      const queryOptions = {
        limit: limit,
        status: status
      };
      
      const result = await dynamoService.listFileMetadata(queryOptions);
      
      // Apply client-side pagination (in production, use DynamoDB pagination)
      const paginatedFiles = result.items.slice(offset, offset + limit);
      
      res.json({
        success: true,
        data: {
          files: paginatedFiles,
          pagination: {
            page,
            limit,
            total: result.items.length,
            totalPages: Math.ceil(result.items.length / limit),
            hasMore: !!result.lastEvaluatedKey
          }
        },
        timestamp: new Date().toISOString()
      });
    
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/files - Upload file to S3
 * Requirements: 2.2, 4.1
 */
router.post('/files', 
  upload.single('file'),
  validate(schemas.fileUpload),
  async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'NO_FILE_PROVIDED',
          message: 'No file provided in request'
        },
        timestamp: new Date().toISOString()
      });
    }
    
    const fileId = uuidv4();
    const timestamp = Date.now();
    
    // Upload file to S3
    const uploadResult = await s3Service.uploadFile(
      req.file.buffer,
      req.file.originalname,
      req.file.mimetype,
      fileId
    );
    
    // Log file upload
    loggingService.logFileUpload({
      filename: req.file.originalname,
      size: req.file.size,
      contentType: req.file.mimetype,
      s3Key: uploadResult.s3Key
    });
    
    // Record file upload metrics
    await metricsService.recordFileUpload(
      req.file.size,
      req.file.mimetype,
      true
    );
    
    // Sanitize and create metadata record in DynamoDB
    const sanitizedMetadata = sanitizeFileMetadata({
      filename: req.file.originalname,
      description: req.body.description,
      tags: req.body.tags,
      contentType: req.file.mimetype
    });
    
    const metadata = {
      fileId,
      filename: sanitizedMetadata.filename,
      fileSize: req.file.size,
      contentType: sanitizedMetadata.contentType,
      s3Key: uploadResult.s3Key,
      metadata: {
        etag: uploadResult.etag,
        location: uploadResult.location,
        description: sanitizedMetadata.description,
        tags: sanitizedMetadata.tags
      }
    };
    
    const createdMetadata = await dynamoService.createFileMetadata(metadata);
    
    res.status(201).json({
      success: true,
      data: createdMetadata,
      timestamp: new Date().toISOString()
    });
    
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/metadata/:id - Retrieve file metadata
 * Requirements: 2.2, 4.1
 */
router.get('/metadata/:id',
  validate(schemas.fileId, 'params'),
  async (req, res, next) => {
    try {
      const { id: fileId } = req.params;
      
      // Get metadata from DynamoDB
      const metadata = await dynamoService.getFileMetadata(fileId);
      
      // Optionally get additional S3 metadata
      try {
        const s3Metadata = await s3Service.getFileMetadata(metadata.s3Key);
        metadata.s3Metadata = {
          contentLength: s3Metadata.contentLength,
          lastModified: s3Metadata.lastModified,
          etag: s3Metadata.etag
        };
      } catch (s3Error) {
        // S3 metadata is optional, continue without it
        console.warn('Could not fetch S3 metadata:', s3Error.message);
      }
      
      res.json({
        success: true,
        data: metadata,
        timestamp: new Date().toISOString()
      });
    
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/process/:id - Trigger Lambda processing
 * Requirements: 2.2, 3.2
 */
router.post('/process/:id',
  validate(schemas.fileId, 'params'),
  validate(schemas.processFile),
  async (req, res, next) => {
    try {
      const { id: fileId } = req.params;
      const { processingType, options } = req.body;
      
      // Get file metadata to verify file exists
      const metadata = await dynamoService.getFileMetadata(fileId);
      
      // Update processing status to 'processing'
      await dynamoService.updateFileMetadata(fileId, {
        processingStatus: 'processing'
      });
      
      // Create Lambda payload
      const payload = lambdaService.createFileProcessingPayload(
        fileId,
        metadata.s3Key,
        processingType,
        options
      );
      
      // Invoke file processor Lambda function
      const lambdaResult = await lambdaService.invokeFileProcessor(payload);
      
      // Log file processing request
      loggingService.logFileProcessing(fileId, 'processing');
      
      // Record file processing metrics
      await metricsService.recordFileProcessing(
        0, // Processing time will be recorded when complete
        true,
        metadata.contentType
      );
      
      const response = {
        fileId,
        processingType,
        status: 'processing',
        jobId: payload.requestId,
        lambdaStatusCode: lambdaResult.statusCode,
        estimatedCompletionTime: new Date(Date.now() + 30000).toISOString() // 30 seconds from now
      };
      
      res.status(202).json({
        success: true,
        data: response,
        timestamp: new Date().toISOString()
      });
    
  } catch (error) {
    next(error);
  }
});

// Error handler for multer
router.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        success: false,
        error: {
          code: 'FILE_TOO_LARGE',
          message: `File size exceeds limit of ${config.upload.maxFileSize} bytes`
        },
        timestamp: new Date().toISOString()
      });
    }
  }
  next(error);
});

module.exports = router;