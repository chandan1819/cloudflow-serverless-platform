const AWS = require('aws-sdk');
const sharp = require('sharp');
const { v4: uuidv4 } = require('uuid');

// Initialize AWS clients
const s3 = new AWS.S3();
const dynamodb = new AWS.DynamoDB.DocumentClient();

// Environment variables
const DYNAMODB_TABLE = process.env.DYNAMODB_TABLE_NAME;
const S3_BUCKET = process.env.S3_BUCKET_NAME;

exports.handler = async (event, context) => {
    console.log('Received event:', JSON.stringify(event, null, 2));
    
    try {
        // Handle S3 event
        if (event.Records && event.Records[0].eventSource === 'aws:s3') {
            return await handleS3Event(event);
        }
        
        // Handle API Gateway event
        if (event.httpMethod) {
            return await handleApiGatewayEvent(event, context);
        }
        
        return {
            statusCode: 400,
            body: JSON.stringify({
                error: 'Unsupported event type',
                message: 'This function handles S3 events and API Gateway requests'
            })
        };
        
    } catch (error) {
        console.error('Error processing event:', error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                error: 'Internal server error',
                message: error.message
            })
        };
    }
};

async function handleS3Event(event) {
    const results = [];
    
    for (const record of event.Records) {
        const bucketName = record.s3.bucket.name;
        const objectKey = decodeURIComponent(record.s3.object.key.replace(/\+/g, ' '));
        
        console.log(`Processing file: ${objectKey} from bucket: ${bucketName}`);
        
        try {
            const result = await processFile(bucketName, objectKey);
            results.push(result);
        } catch (error) {
            console.error(`Error processing file ${objectKey}:`, error);
            results.push({
                file: objectKey,
                status: 'error',
                message: error.message
            });
        }
    }
    
    return {
        statusCode: 200,
        body: JSON.stringify({
            message: 'File processing completed',
            results: results
        })
    };
}

async function handleApiGatewayEvent(event, context) {
    const httpMethod = event.httpMethod;
    const path = event.path;
    
    if (httpMethod === 'POST' && path.includes('/process')) {
        // Extract file ID from path
        const pathParts = path.split('/');
        if (pathParts.length >= 3) {
            const fileId = pathParts[pathParts.length - 2]; // Assuming path like /api/files/{id}/process
            return await processFileById(fileId);
        }
    }
    
    return {
        statusCode: 404,
        body: JSON.stringify({
            error: 'Not found',
            message: 'Endpoint not found'
        })
    };
}

async function processFile(bucketName, objectKey) {
    try {
        // Get file metadata
        const headResponse = await s3.headObject({
            Bucket: bucketName,
            Key: objectKey
        }).promise();
        
        const contentType = headResponse.ContentType || '';
        const fileSize = headResponse.ContentLength || 0;
        
        // Generate file ID
        const fileId = uuidv4();
        
        // Initialize metadata
        const metadata = {
            file_id: fileId,
            filename: objectKey.split('/').pop(),
            upload_timestamp: Math.floor(Date.now() / 1000),
            file_size: fileSize,
            content_type: contentType,
            processing_status: 'processing',
            s3_key: objectKey,
            metadata: {}
        };
        
        // Process based on content type
        if (contentType.startsWith('image/')) {
            await processImage(bucketName, objectKey, metadata);
        } else if (contentType === 'application/pdf') {
            await processDocument(bucketName, objectKey, metadata);
        } else {
            metadata.processing_status = 'completed';
            metadata.metadata.type = 'generic';
        }
        
        // Save metadata to DynamoDB
        await saveMetadata(metadata);
        
        console.log(`Successfully processed file: ${objectKey}`);
        return {
            file: objectKey,
            file_id: fileId,
            status: 'success',
            processing_status: metadata.processing_status
        };
        
    } catch (error) {
        console.error(`Error processing file ${objectKey}:`, error);
        throw error;
    }
}

async function processImage(bucketName, objectKey, metadata) {
    try {
        // Download image from S3
        const response = await s3.getObject({
            Bucket: bucketName,
            Key: objectKey
        }).promise();
        
        // Process image with Sharp
        const image = sharp(response.Body);
        const imageMetadata = await image.metadata();
        
        // Extract image metadata
        metadata.metadata = {
            dimensions: {
                width: imageMetadata.width,
                height: imageMetadata.height
            },
            format: imageMetadata.format,
            channels: imageMetadata.channels,
            type: 'image'
        };
        
        // Create thumbnail (max 200x200)
        if (imageMetadata.width > 200 || imageMetadata.height > 200) {
            const thumbnailBuffer = await image
                .resize(200, 200, { fit: 'inside', withoutEnlargement: true })
                .jpeg({ quality: 80 })
                .toBuffer();
            
            // Save thumbnail to S3
            const thumbnailKey = `thumbnails/${objectKey.split('/').pop()}`;
            await s3.putObject({
                Bucket: bucketName,
                Key: thumbnailKey,
                Body: thumbnailBuffer,
                ContentType: 'image/jpeg'
            }).promise();
            
            metadata.metadata.thumbnail_key = thumbnailKey;
        }
        
        metadata.processing_status = 'completed';
        
    } catch (error) {
        console.error(`Error processing image ${objectKey}:`, error);
        metadata.processing_status = 'failed';
        metadata.metadata.error = error.message;
    }
}

async function processDocument(bucketName, objectKey, metadata) {
    try {
        // For now, just mark as processed
        // In a real implementation, you might use libraries like pdf-parse
        metadata.metadata = {
            type: 'document',
            format: 'pdf'
        };
        
        metadata.processing_status = 'completed';
        
    } catch (error) {
        console.error(`Error processing document ${objectKey}:`, error);
        metadata.processing_status = 'failed';
        metadata.metadata.error = error.message;
    }
}

async function processFileById(fileId) {
    try {
        // Get file metadata from DynamoDB
        const response = await dynamodb.get({
            TableName: DYNAMODB_TABLE,
            Key: { file_id: fileId }
        }).promise();
        
        if (!response.Item) {
            return {
                statusCode: 404,
                body: JSON.stringify({
                    error: 'File not found',
                    message: `File with ID ${fileId} not found`
                })
            };
        }
        
        const item = response.Item;
        const s3Key = item.s3_key;
        
        // Reprocess the file
        const result = await processFile(S3_BUCKET, s3Key);
        
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: 'File processing initiated',
                file_id: fileId,
                result: result
            })
        };
        
    } catch (error) {
        console.error(`Error processing file by ID ${fileId}:`, error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                error: 'Processing failed',
                message: error.message
            })
        };
    }
}

async function saveMetadata(metadata) {
    try {
        // Add version for sort key
        metadata.version = 1;
        
        await dynamodb.put({
            TableName: DYNAMODB_TABLE,
            Item: metadata
        }).promise();
        
        console.log(`Saved metadata for file: ${metadata.file_id}`);
        
    } catch (error) {
        console.error('Error saving metadata:', error);
        throw error;
    }
}

// Export functions for testing
module.exports = {
    handler: exports.handler,
    handleS3Event,
    handleApiGatewayEvent,
    processFile,
    processImage,
    processDocument,
    processFileById,
    saveMetadata
};