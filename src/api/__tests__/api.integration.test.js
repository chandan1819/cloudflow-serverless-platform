const request = require('supertest');
const AWS = require('aws-sdk');
const app = require('../server');

// Get mock instances
const mockS3 = new AWS.S3();
const mockDynamoDB = new AWS.DynamoDB.DocumentClient();
const mockLambda = new AWS.Lambda();

describe('API Integration Tests', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('Health Endpoints', () => {
        test('GET /health should return basic health status', async () => {
            const response = await request(app)
                .get('/health')
                .expect(200);

            expect(response.body).toMatchObject({
                success: true,
                status: 'healthy',
                version: '1.0.0',
                environment: 'test'
            });
            expect(response.body.timestamp).toBeDefined();
            expect(response.body.uptime).toBeDefined();
        });

        test('GET /health/detailed should return detailed health with AWS services', async () => {
            // Mock successful AWS service checks
            mockS3.headBucket.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const mockDescribeTable = jest.fn().mockReturnValue({
                promise: () => Promise.resolve({
                    Table: { TableName: 'test-table' }
                })
            });

            // Mock DynamoDB constructor to return object with describeTable
            AWS.DynamoDB.mockImplementation(() => ({
                describeTable: mockDescribeTable
            }));

            const response = await request(app)
                .get('/health/detailed')
                .expect(200);

            expect(response.body).toMatchObject({
                success: true,
                status: 'healthy',
                services: {
                    api: { status: 'healthy' },
                    s3: { status: 'healthy' },
                    dynamodb: { status: 'healthy' }
                }
            });
        });

        test('GET /health/detailed should handle AWS service failures', async () => {
            // Mock S3 failure
            mockS3.headBucket.mockReturnValue({
                promise: () => Promise.reject(new Error('S3 connection failed'))
            });

            // Mock DynamoDB failure
            const mockDescribeTable = jest.fn().mockReturnValue({
                promise: () => Promise.reject(new Error('DynamoDB connection failed'))
            });

            AWS.DynamoDB.mockImplementation(() => ({
                describeTable: mockDescribeTable
            }));

            const response = await request(app)
                .get('/health/detailed')
                .expect(503);

            expect(response.body).toMatchObject({
                success: false,
                status: 'degraded',
                services: {
                    api: { status: 'healthy' },
                    s3: { status: 'unhealthy' },
                    dynamodb: { status: 'unhealthy' }
                }
            });
        });

        test('GET /health/ready should return readiness status', async () => {
            const response = await request(app)
                .get('/health/ready')
                .expect(200);

            expect(response.body).toMatchObject({
                success: true,
                status: 'ready'
            });
        });

        test('GET /health/live should return liveness status', async () => {
            const response = await request(app)
                .get('/health/live')
                .expect(200);

            expect(response.body).toMatchObject({
                success: true,
                status: 'alive'
            });
        });
    });

    describe('File Management Endpoints', () => {
        describe('GET /api/files', () => {
            test('should list files with pagination', async () => {
                const mockFiles = [
                    {
                        fileId: 'file-1',
                        filename: 'test1.jpg',
                        processingStatus: 'completed'
                    },
                    {
                        fileId: 'file-2',
                        filename: 'test2.pdf',
                        processingStatus: 'processing'
                    }
                ];

                mockDynamoDB.scan.mockReturnValue({
                    promise: () => Promise.resolve({
                        Items: mockFiles,
                        Count: 2
                    })
                });

                const response = await request(app)
                    .get('/api/files?page=1&limit=10')
                    .expect(200);

                expect(response.body).toMatchObject({
                    success: true,
                    data: {
                        files: mockFiles,
                        pagination: {
                            page: 1,
                            limit: 10,
                            total: 2,
                            totalPages: 1
                        }
                    }
                });
            });

            test('should filter files by status', async () => {
                const mockFiles = [
                    {
                        fileId: 'file-1',
                        filename: 'test1.jpg',
                        processingStatus: 'completed'
                    }
                ];

                mockDynamoDB.scan.mockReturnValue({
                    promise: () => Promise.resolve({
                        Items: mockFiles,
                        Count: 1
                    })
                });

                const response = await request(app)
                    .get('/api/files?page=1&limit=10&status=completed')
                    .expect(200);

                expect(response.body.data.files).toHaveLength(1);
                expect(response.body.data.files[0].processingStatus).toBe('completed');
            });

            test('should handle DynamoDB errors', async () => {
                mockDynamoDB.scan.mockReturnValue({
                    promise: () => Promise.reject(new Error('DynamoDB error'))
                });

                const response = await request(app)
                    .get('/api/files?page=1&limit=10')
                    .expect(500);

                expect(response.body.success).toBe(false);
            });

            test('should validate pagination parameters', async () => {
                const response = await request(app)
                    .get('/api/files?page=0&limit=101')
                    .expect(400);

                expect(response.body.success).toBe(false);
            });
        });

        describe('POST /api/files', () => {
            test('should upload file successfully', async () => {
                const mockUploadResult = {
                    s3Key: 'uploads/test-file.jpg',
                    etag: 'mock-etag',
                    location: 'https://s3.amazonaws.com/test-bucket/uploads/test-file.jpg'
                };

                const mockMetadata = {
                    fileId: 'test-file-id',
                    filename: 'test-file.jpg',
                    fileSize: 1024,
                    contentType: 'image/jpeg',
                    processingStatus: 'pending'
                };

                // Mock S3 upload
                mockS3.upload.mockReturnValue({
                    promise: () => Promise.resolve(mockUploadResult)
                });

                // Mock DynamoDB put
                mockDynamoDB.put.mockReturnValue({
                    promise: () => Promise.resolve({})
                });

                const response = await request(app)
                    .post('/api/files')
                    .attach('file', Buffer.from('fake-image-data'), 'test-file.jpg')
                    .field('description', 'Test file upload')
                    .field('tags', 'test,upload')
                    .expect(201);

                expect(response.body).toMatchObject({
                    success: true,
                    data: expect.objectContaining({
                        filename: 'test-file.jpg',
                        contentType: 'image/jpeg'
                    })
                });
            });

            test('should reject upload without file', async () => {
                const response = await request(app)
                    .post('/api/files')
                    .field('description', 'Test without file')
                    .expect(400);

                expect(response.body).toMatchObject({
                    success: false,
                    error: {
                        code: 'NO_FILE_PROVIDED'
                    }
                });
            });

            test('should reject unsupported file types', async () => {
                const response = await request(app)
                    .post('/api/files')
                    .attach('file', Buffer.from('fake-data'), {
                        filename: 'test.exe',
                        contentType: 'application/x-executable'
                    })
                    .expect(400);

                expect(response.body.success).toBe(false);
            });

            test('should handle S3 upload errors', async () => {
                mockS3.upload.mockReturnValue({
                    promise: () => Promise.reject(new Error('S3 upload failed'))
                });

                const response = await request(app)
                    .post('/api/files')
                    .attach('file', Buffer.from('fake-image-data'), 'test-file.jpg')
                    .expect(500);

                expect(response.body.success).toBe(false);
            });

            test('should handle large file rejection', async () => {
                const largeBuffer = Buffer.alloc(11 * 1024 * 1024); // 11MB

                const response = await request(app)
                    .post('/api/files')
                    .attach('file', largeBuffer, 'large-file.jpg')
                    .expect(400);

                expect(response.body).toMatchObject({
                    success: false,
                    error: {
                        code: 'FILE_TOO_LARGE'
                    }
                });
            });
        });

        describe('GET /api/metadata/:id', () => {
            test('should retrieve file metadata successfully', async () => {
                const mockMetadata = {
                    fileId: 'test-file-id',
                    filename: 'test-file.jpg',
                    fileSize: 1024,
                    contentType: 'image/jpeg',
                    s3Key: 'uploads/test-file.jpg',
                    processingStatus: 'completed'
                };

                const mockS3Metadata = {
                    contentLength: 1024,
                    lastModified: new Date(),
                    etag: 'mock-etag'
                };

                // Mock DynamoDB get
                mockDynamoDB.get.mockReturnValue({
                    promise: () => Promise.resolve({
                        Item: mockMetadata
                    })
                });

                // Mock S3 headObject
                mockS3.headObject.mockReturnValue({
                    promise: () => Promise.resolve(mockS3Metadata)
                });

                const response = await request(app)
                    .get('/api/metadata/test-file-id')
                    .expect(200);

                expect(response.body).toMatchObject({
                    success: true,
                    data: expect.objectContaining({
                        fileId: 'test-file-id',
                        filename: 'test-file.jpg',
                        s3Metadata: expect.objectContaining({
                            contentLength: 1024,
                            etag: 'mock-etag'
                        })
                    })
                });
            });

            test('should handle file not found', async () => {
                mockDynamoDB.get.mockReturnValue({
                    promise: () => Promise.resolve({})
                });

                const response = await request(app)
                    .get('/api/metadata/non-existent-id')
                    .expect(404);

                expect(response.body.success).toBe(false);
            });

            test('should handle S3 metadata fetch failure gracefully', async () => {
                const mockMetadata = {
                    fileId: 'test-file-id',
                    filename: 'test-file.jpg',
                    s3Key: 'uploads/test-file.jpg'
                };

                mockDynamoDB.get.mockReturnValue({
                    promise: () => Promise.resolve({
                        Item: mockMetadata
                    })
                });

                // Mock S3 headObject to fail
                mockS3.headObject.mockReturnValue({
                    promise: () => Promise.reject(new Error('S3 error'))
                });

                const response = await request(app)
                    .get('/api/metadata/test-file-id')
                    .expect(200);

                expect(response.body.data.s3Metadata).toBeUndefined();
            });

            test('should validate file ID format', async () => {
                const response = await request(app)
                    .get('/api/metadata/invalid-id-format')
                    .expect(400);

                expect(response.body.success).toBe(false);
            });
        });

        describe('POST /api/process/:id', () => {
            test('should trigger file processing successfully', async () => {
                const mockMetadata = {
                    fileId: 'test-file-id',
                    filename: 'test-file.jpg',
                    s3Key: 'uploads/test-file.jpg',
                    processingStatus: 'pending'
                };

                const mockLambdaResult = {
                    StatusCode: 200,
                    Payload: JSON.stringify({
                        statusCode: 200,
                        body: JSON.stringify({ message: 'Processing started' })
                    })
                };

                // Mock DynamoDB get
                mockDynamoDB.get.mockReturnValue({
                    promise: () => Promise.resolve({
                        Item: mockMetadata
                    })
                });

                // Mock DynamoDB update
                mockDynamoDB.update.mockReturnValue({
                    promise: () => Promise.resolve({})
                });

                // Mock Lambda invoke
                mockLambda.invoke.mockReturnValue({
                    promise: () => Promise.resolve(mockLambdaResult)
                });

                const response = await request(app)
                    .post('/api/process/test-file-id')
                    .send({
                        processingType: 'image-resize',
                        options: {
                            width: 800,
                            height: 600
                        }
                    })
                    .expect(202);

                expect(response.body).toMatchObject({
                    success: true,
                    data: expect.objectContaining({
                        fileId: 'test-file-id',
                        processingType: 'image-resize',
                        status: 'processing'
                    })
                });
            });

            test('should handle file not found for processing', async () => {
                mockDynamoDB.get.mockReturnValue({
                    promise: () => Promise.resolve({})
                });

                const response = await request(app)
                    .post('/api/process/non-existent-id')
                    .send({
                        processingType: 'image-resize'
                    })
                    .expect(404);

                expect(response.body.success).toBe(false);
            });

            test('should handle Lambda invocation errors', async () => {
                const mockMetadata = {
                    fileId: 'test-file-id',
                    filename: 'test-file.jpg',
                    s3Key: 'uploads/test-file.jpg'
                };

                mockDynamoDB.get.mockReturnValue({
                    promise: () => Promise.resolve({
                        Item: mockMetadata
                    })
                });

                mockDynamoDB.update.mockReturnValue({
                    promise: () => Promise.resolve({})
                });

                mockLambda.invoke.mockReturnValue({
                    promise: () => Promise.reject(new Error('Lambda invocation failed'))
                });

                const response = await request(app)
                    .post('/api/process/test-file-id')
                    .send({
                        processingType: 'image-resize'
                    })
                    .expect(500);

                expect(response.body.success).toBe(false);
            });

            test('should validate processing request body', async () => {
                const response = await request(app)
                    .post('/api/process/test-file-id')
                    .send({
                        // Missing processingType
                        options: {}
                    })
                    .expect(400);

                expect(response.body.success).toBe(false);
            });
        });
    });

    describe('Error Handling', () => {
        test('should handle 404 for unknown endpoints', async () => {
            const response = await request(app)
                .get('/api/unknown-endpoint')
                .expect(404);

            expect(response.body).toMatchObject({
                success: false,
                error: {
                    code: 'NOT_FOUND',
                    message: 'Endpoint not found'
                }
            });
        });

        test('should handle malformed JSON in request body', async () => {
            const response = await request(app)
                .post('/api/process/test-file-id')
                .set('Content-Type', 'application/json')
                .send('{"invalid": json}')
                .expect(400);

            expect(response.body.success).toBe(false);
        });
    });

    describe('Root Endpoint', () => {
        test('GET / should return API information', async () => {
            const response = await request(app)
                .get('/')
                .expect(200);

            expect(response.body).toMatchObject({
                success: true,
                message: 'AWS Microservices Platform API',
                version: '1.0.0'
            });
        });
    });
});