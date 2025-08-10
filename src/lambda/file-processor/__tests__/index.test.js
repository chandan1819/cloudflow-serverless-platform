// Mock AWS SDK before requiring the module
const mockS3 = {
    headObject: jest.fn(),
    getObject: jest.fn(),
    putObject: jest.fn()
};

const mockDynamoDB = {
    get: jest.fn(),
    put: jest.fn(),
    update: jest.fn()
};

jest.mock('aws-sdk', () => ({
    S3: jest.fn(() => mockS3),
    DynamoDB: {
        DocumentClient: jest.fn(() => mockDynamoDB)
    }
}));

// Mock Sharp
const mockSharp = {
    metadata: jest.fn(),
    resize: jest.fn(),
    jpeg: jest.fn(),
    toBuffer: jest.fn()
};

jest.mock('sharp', () => jest.fn(() => mockSharp));

const sharp = require('sharp');
const {
    handler,
    handleS3Event,
    handleApiGatewayEvent,
    processFile,
    processImage,
    processDocument,
    processFileById,
    saveMetadata
} = require('../index');

// Mock environment variables
process.env.DYNAMODB_TABLE_NAME = 'test-table';
process.env.S3_BUCKET_NAME = 'test-bucket';

describe('File Processor Lambda Function', () => {
    beforeEach(() => {
        // Clear all mocks before each test
        jest.clearAllMocks();
        
        // Reset mock implementations
        mockSharp.resize.mockReturnThis();
        mockSharp.jpeg.mockReturnThis();
        
        // Mock console methods
        console.log = jest.fn();
        console.error = jest.fn();
    });

    describe('handler', () => {
        test('should handle S3 event', async () => {
            const s3Event = {
                Records: [{
                    eventSource: 'aws:s3',
                    s3: {
                        bucket: { name: 'test-bucket' },
                        object: { key: 'test-file.jpg' }
                    }
                }]
            };

            // Mock S3 responses
            mockS3.headObject.mockReturnValue({
                promise: () => Promise.resolve({
                    ContentType: 'image/jpeg',
                    ContentLength: 1024
                })
            });

            mockS3.getObject.mockReturnValue({
                promise: () => Promise.resolve({
                    Body: Buffer.from('fake-image-data')
                })
            });

            mockS3.putObject.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Mock DynamoDB response
            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Mock Sharp
            mockSharp.metadata.mockResolvedValue({
                width: 800,
                height: 600,
                format: 'jpeg',
                channels: 3
            });
            mockSharp.toBuffer.mockResolvedValue(Buffer.from('thumbnail-data'));

            const result = await handler(s3Event);

            expect(result.statusCode).toBe(200);
            expect(JSON.parse(result.body).message).toBe('File processing completed');
        });

        test('should handle API Gateway event', async () => {
            const apiEvent = {
                httpMethod: 'POST',
                path: '/api/files/123/process'
            };

            // Mock DynamoDB get
            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({
                    Item: {
                        file_id: '123',
                        s3_key: 'test-file.jpg'
                    }
                })
            });

            // Mock S3 headObject
            mockS3.headObject.mockReturnValue({
                promise: () => Promise.resolve({
                    ContentType: 'image/jpeg',
                    ContentLength: 1024
                })
            });

            // Mock DynamoDB put
            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await handler(apiEvent);

            expect(result.statusCode).toBe(200);
            expect(JSON.parse(result.body).message).toBe('File processing initiated');
        });

        test('should handle unsupported event type', async () => {
            const unsupportedEvent = {
                source: 'unknown'
            };

            const result = await handler(unsupportedEvent);

            expect(result.statusCode).toBe(400);
            expect(JSON.parse(result.body).error).toBe('Unsupported event type');
        });

        test('should handle errors gracefully', async () => {
            const s3Event = {
                Records: [{
                    eventSource: 'aws:s3',
                    s3: {
                        bucket: { name: 'test-bucket' },
                        object: { key: 'test-file.jpg' }
                    }
                }]
            };

            // Mock S3 headObject to throw error
            mockS3.headObject.mockReturnValue({
                promise: () => Promise.reject(new Error('S3 error'))
            });

            const result = await handler(s3Event);

            expect(result.statusCode).toBe(200);
            const body = JSON.parse(result.body);
            expect(body.results[0].status).toBe('error');
        });
    });

    describe('processFile', () => {
        test('should process image file successfully', async () => {
            // Mock S3 headObject
            mockS3.headObject.mockReturnValue({
                promise: () => Promise.resolve({
                    ContentType: 'image/jpeg',
                    ContentLength: 1024
                })
            });

            // Mock S3 getObject
            mockS3.getObject.mockReturnValue({
                promise: () => Promise.resolve({
                    Body: Buffer.from('fake-image-data')
                })
            });

            // Mock S3 putObject
            mockS3.putObject.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Mock DynamoDB put
            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Mock Sharp
            mockSharp.metadata.mockResolvedValue({
                width: 800,
                height: 600,
                format: 'jpeg',
                channels: 3
            });
            mockSharp.toBuffer.mockResolvedValue(Buffer.from('thumbnail-data'));

            const result = await processFile('test-bucket', 'test-image.jpg');

            expect(result.status).toBe('success');
            expect(result.file).toBe('test-image.jpg');
            expect(result.file_id).toBeDefined();
        });

        test('should process PDF file successfully', async () => {
            // Mock S3 headObject
            mockS3.headObject.mockReturnValue({
                promise: () => Promise.resolve({
                    ContentType: 'application/pdf',
                    ContentLength: 2048
                })
            });

            // Mock DynamoDB put
            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await processFile('test-bucket', 'test-document.pdf');

            expect(result.status).toBe('success');
            expect(result.file).toBe('test-document.pdf');
            expect(result.processing_status).toBe('completed');
        });

        test('should process generic file successfully', async () => {
            // Mock S3 headObject
            mockS3.headObject.mockReturnValue({
                promise: () => Promise.resolve({
                    ContentType: 'text/plain',
                    ContentLength: 512
                })
            });

            // Mock DynamoDB put
            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await processFile('test-bucket', 'test-file.txt');

            expect(result.status).toBe('success');
            expect(result.processing_status).toBe('completed');
        });
    });

    describe('processImage', () => {
        test('should process image and create thumbnail for large images', async () => {
            const metadata = {
                file_id: 'test-id',
                metadata: {}
            };

            // Mock S3 getObject
            mockS3.getObject.mockReturnValue({
                promise: () => Promise.resolve({
                    Body: Buffer.from('fake-image-data')
                })
            });

            // Mock S3 putObject
            mockS3.putObject.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Mock Sharp
            mockSharp.metadata.mockResolvedValue({
                width: 800,
                height: 600,
                format: 'jpeg',
                channels: 3
            });
            mockSharp.toBuffer.mockResolvedValue(Buffer.from('thumbnail-data'));

            await processImage('test-bucket', 'test-image.jpg', metadata);

            expect(metadata.processing_status).toBe('completed');
            expect(metadata.metadata.dimensions).toEqual({ width: 800, height: 600 });
            expect(metadata.metadata.thumbnail_key).toBeDefined();
        });

        test('should process small image without creating thumbnail', async () => {
            const metadata = {
                file_id: 'test-id',
                metadata: {}
            };

            // Mock S3 getObject
            mockS3.getObject.mockReturnValue({
                promise: () => Promise.resolve({
                    Body: Buffer.from('fake-image-data')
                })
            });

            // Mock Sharp
            mockSharp.metadata.mockResolvedValue({
                width: 100,
                height: 100,
                format: 'jpeg',
                channels: 3
            });

            await processImage('test-bucket', 'small-image.jpg', metadata);

            expect(metadata.processing_status).toBe('completed');
            expect(metadata.metadata.thumbnail_key).toBeUndefined();
        });

        test('should handle image processing errors', async () => {
            const metadata = {
                file_id: 'test-id',
                metadata: {}
            };

            // Mock S3 getObject to throw error
            mockS3.getObject.mockReturnValue({
                promise: () => Promise.reject(new Error('S3 error'))
            });

            await processImage('test-bucket', 'error-image.jpg', metadata);

            expect(metadata.processing_status).toBe('failed');
            expect(metadata.metadata.error).toBe('S3 error');
        });
    });

    describe('processFileById', () => {
        test('should process file by ID successfully', async () => {
            // Mock DynamoDB get
            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({
                    Item: {
                        file_id: 'test-id',
                        s3_key: 'test-file.jpg'
                    }
                })
            });

            // Mock S3 headObject
            mockS3.headObject.mockReturnValue({
                promise: () => Promise.resolve({
                    ContentType: 'image/jpeg',
                    ContentLength: 1024
                })
            });

            // Mock DynamoDB put
            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await processFileById('test-id');

            expect(result.statusCode).toBe(200);
            const body = JSON.parse(result.body);
            expect(body.message).toBe('File processing initiated');
            expect(body.file_id).toBe('test-id');
        });

        test('should return 404 for non-existent file', async () => {
            // Mock DynamoDB get to return empty result
            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await processFileById('non-existent-id');

            expect(result.statusCode).toBe(404);
            const body = JSON.parse(result.body);
            expect(body.error).toBe('File not found');
        });

        test('should handle DynamoDB errors', async () => {
            // Mock DynamoDB get to throw error
            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.reject(new Error('DynamoDB error'))
            });

            const result = await processFileById('test-id');

            expect(result.statusCode).toBe(500);
            const body = JSON.parse(result.body);
            expect(body.error).toBe('Processing failed');
        });
    });

    describe('saveMetadata', () => {
        test('should save metadata to DynamoDB successfully', async () => {
            const metadata = {
                file_id: 'test-id',
                filename: 'test-file.jpg'
            };

            // Mock DynamoDB put
            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            await saveMetadata(metadata);

            expect(metadata.version).toBe(1);
        });

        test('should handle DynamoDB errors', async () => {
            const metadata = {
                file_id: 'test-id',
                filename: 'test-file.jpg'
            };

            // Mock DynamoDB put to throw error
            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.reject(new Error('DynamoDB error'))
            });

            await expect(saveMetadata(metadata)).rejects.toThrow('DynamoDB error');
        });
    });
});