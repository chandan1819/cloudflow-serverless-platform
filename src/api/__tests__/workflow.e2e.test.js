const request = require('supertest');
const AWS = require('aws-sdk');
const app = require('../server');

// Get mock instances
const mockS3 = new AWS.S3();
const mockDynamoDB = new AWS.DynamoDB.DocumentClient();
const mockLambda = new AWS.Lambda();

describe('End-to-End Workflow Tests', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('Complete File Upload and Processing Workflow', () => {
        test('should handle complete file lifecycle: upload -> list -> get metadata -> process', async () => {
            const fileId = 'test-workflow-file-id';
            
            // Step 1: Upload file
            const mockUploadResult = {
                s3Key: `uploads/${fileId}/test-image.jpg`,
                etag: 'mock-etag-123',
                location: `https://s3.amazonaws.com/test-bucket/uploads/${fileId}/test-image.jpg`
            };

            mockS3.upload.mockReturnValue({
                promise: () => Promise.resolve(mockUploadResult)
            });

            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const uploadResponse = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-image-data'), 'test-image.jpg')
                .field('description', 'Test workflow image')
                .field('tags', 'test,workflow,e2e')
                .expect(201);

            expect(uploadResponse.body.success).toBe(true);
            const uploadedFileId = uploadResponse.body.data.fileId;

            // Step 2: List files and verify upload
            const mockFiles = [
                {
                    fileId: uploadedFileId,
                    filename: 'test-image.jpg',
                    processingStatus: 'pending',
                    contentType: 'image/jpeg',
                    fileSize: 15
                }
            ];

            mockDynamoDB.scan.mockReturnValue({
                promise: () => Promise.resolve({
                    Items: mockFiles,
                    Count: 1
                })
            });

            const listResponse = await request(app)
                .get('/api/files?page=1&limit=10')
                .expect(200);

            expect(listResponse.body.data.files).toHaveLength(1);
            expect(listResponse.body.data.files[0].fileId).toBe(uploadedFileId);

            // Step 3: Get file metadata
            const mockMetadata = {
                fileId: uploadedFileId,
                filename: 'test-image.jpg',
                fileSize: 15,
                contentType: 'image/jpeg',
                s3Key: mockUploadResult.s3Key,
                processingStatus: 'pending',
                metadata: {
                    description: 'Test workflow image',
                    tags: ['test', 'workflow', 'e2e']
                }
            };

            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({
                    Item: mockMetadata
                })
            });

            mockS3.headObject.mockReturnValue({
                promise: () => Promise.resolve({
                    ContentLength: 15,
                    LastModified: new Date(),
                    ETag: 'mock-etag-123'
                })
            });

            const metadataResponse = await request(app)
                .get(`/api/metadata/${uploadedFileId}`)
                .expect(200);

            expect(metadataResponse.body.data).toMatchObject({
                fileId: uploadedFileId,
                filename: 'test-image.jpg',
                processingStatus: 'pending'
            });

            // Step 4: Trigger processing
            mockDynamoDB.update.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const mockLambdaResult = {
                StatusCode: 200,
                Payload: JSON.stringify({
                    statusCode: 200,
                    body: JSON.stringify({
                        message: 'Processing started',
                        fileId: uploadedFileId
                    })
                })
            };

            mockLambda.invoke.mockReturnValue({
                promise: () => Promise.resolve(mockLambdaResult)
            });

            const processResponse = await request(app)
                .post(`/api/process/${uploadedFileId}`)
                .send({
                    processingType: 'image-resize',
                    options: {
                        width: 800,
                        height: 600,
                        quality: 85
                    }
                })
                .expect(202);

            expect(processResponse.body.data).toMatchObject({
                fileId: uploadedFileId,
                processingType: 'image-resize',
                status: 'processing'
            });

            // Step 5: Verify processing status update
            const updatedMetadata = {
                ...mockMetadata,
                processingStatus: 'processing'
            };

            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({
                    Item: updatedMetadata
                })
            });

            const updatedMetadataResponse = await request(app)
                .get(`/api/metadata/${uploadedFileId}`)
                .expect(200);

            expect(updatedMetadataResponse.body.data.processingStatus).toBe('processing');
        });

        test('should handle file upload with processing failure recovery', async () => {
            const fileId = 'test-failure-recovery-id';
            
            // Step 1: Upload file successfully
            mockS3.upload.mockReturnValue({
                promise: () => Promise.resolve({
                    s3Key: `uploads/${fileId}/test-doc.pdf`,
                    etag: 'mock-etag-456',
                    location: `https://s3.amazonaws.com/test-bucket/uploads/${fileId}/test-doc.pdf`
                })
            });

            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const uploadResponse = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-pdf-data'), 'test-doc.pdf')
                .field('description', 'Test document for failure recovery')
                .expect(201);

            const uploadedFileId = uploadResponse.body.data.fileId;

            // Step 2: First processing attempt fails
            const mockMetadata = {
                fileId: uploadedFileId,
                filename: 'test-doc.pdf',
                s3Key: `uploads/${fileId}/test-doc.pdf`,
                processingStatus: 'pending'
            };

            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({
                    Item: mockMetadata
                })
            });

            mockDynamoDB.update.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Mock Lambda failure
            mockLambda.invoke.mockReturnValue({
                promise: () => Promise.reject(new Error('Lambda service temporarily unavailable'))
            });

            const failedProcessResponse = await request(app)
                .post(`/api/process/${uploadedFileId}`)
                .send({
                    processingType: 'document-extract',
                    options: {
                        extractText: true
                    }
                })
                .expect(500);

            expect(failedProcessResponse.body.success).toBe(false);

            // Step 3: Retry processing (should succeed)
            const mockLambdaSuccessResult = {
                StatusCode: 200,
                Payload: JSON.stringify({
                    statusCode: 200,
                    body: JSON.stringify({
                        message: 'Processing started successfully',
                        fileId: uploadedFileId
                    })
                })
            };

            mockLambda.invoke.mockReturnValue({
                promise: () => Promise.resolve(mockLambdaSuccessResult)
            });

            const retryProcessResponse = await request(app)
                .post(`/api/process/${uploadedFileId}`)
                .send({
                    processingType: 'document-extract',
                    options: {
                        extractText: true
                    }
                })
                .expect(202);

            expect(retryProcessResponse.body.data.status).toBe('processing');
        });

        test('should handle concurrent file uploads', async () => {
            // Mock successful uploads for multiple files
            mockS3.upload.mockReturnValue({
                promise: () => Promise.resolve({
                    s3Key: 'uploads/concurrent-test/file.jpg',
                    etag: 'mock-etag-concurrent',
                    location: 'https://s3.amazonaws.com/test-bucket/uploads/concurrent-test/file.jpg'
                })
            });

            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Create multiple concurrent upload requests
            const uploadPromises = Array.from({ length: 3 }, (_, index) => 
                request(app)
                    .post('/api/files')
                    .attach('file', Buffer.from(`fake-data-${index}`), `test-file-${index}.jpg`)
                    .field('description', `Concurrent test file ${index}`)
            );

            const responses = await Promise.all(uploadPromises);

            // Verify all uploads succeeded
            responses.forEach((response, index) => {
                expect(response.status).toBe(201);
                expect(response.body.success).toBe(true);
                expect(response.body.data.filename).toBe(`test-file-${index}.jpg`);
            });

            // Verify all files are listed
            const mockFiles = responses.map((response, index) => ({
                fileId: response.body.data.fileId,
                filename: `test-file-${index}.jpg`,
                processingStatus: 'pending'
            }));

            mockDynamoDB.scan.mockReturnValue({
                promise: () => Promise.resolve({
                    Items: mockFiles,
                    Count: 3
                })
            });

            const listResponse = await request(app)
                .get('/api/files?page=1&limit=10')
                .expect(200);

            expect(listResponse.body.data.files).toHaveLength(3);
        });
    });

    describe('Error Recovery Workflows', () => {
        test('should handle S3 upload failure with proper cleanup', async () => {
            // Mock S3 upload failure
            mockS3.upload.mockReturnValue({
                promise: () => Promise.reject(new Error('S3 service unavailable'))
            });

            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-image-data'), 'test-failure.jpg')
                .field('description', 'Test S3 failure handling')
                .expect(500);

            expect(response.body.success).toBe(false);
            
            // Verify DynamoDB put was not called (no orphaned metadata)
            expect(mockDynamoDB.put).not.toHaveBeenCalled();
        });

        test('should handle DynamoDB failure after successful S3 upload', async () => {
            // Mock successful S3 upload
            mockS3.upload.mockReturnValue({
                promise: () => Promise.resolve({
                    s3Key: 'uploads/test-db-failure/file.jpg',
                    etag: 'mock-etag-db-failure',
                    location: 'https://s3.amazonaws.com/test-bucket/uploads/test-db-failure/file.jpg'
                })
            });

            // Mock DynamoDB failure
            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.reject(new Error('DynamoDB write failed'))
            });

            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-image-data'), 'test-db-failure.jpg')
                .field('description', 'Test DynamoDB failure handling')
                .expect(500);

            expect(response.body.success).toBe(false);
            
            // In a production system, you might want to implement cleanup logic
            // to remove the S3 object if DynamoDB write fails
        });

        test('should handle malformed file processing requests gracefully', async () => {
            const mockMetadata = {
                fileId: 'test-malformed-request',
                filename: 'test-file.jpg',
                s3Key: 'uploads/test-file.jpg',
                processingStatus: 'pending'
            };

            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({
                    Item: mockMetadata
                })
            });

            // Test with invalid processing type
            const invalidTypeResponse = await request(app)
                .post('/api/process/test-malformed-request')
                .send({
                    processingType: 'invalid-type',
                    options: {}
                })
                .expect(400);

            expect(invalidTypeResponse.body.success).toBe(false);

            // Test with missing required fields
            const missingFieldsResponse = await request(app)
                .post('/api/process/test-malformed-request')
                .send({
                    options: {
                        width: 800
                    }
                    // Missing processingType
                })
                .expect(400);

            expect(missingFieldsResponse.body.success).toBe(false);
        });
    });

    describe('Data Cleanup and Validation', () => {
        test('should properly sanitize file metadata', async () => {
            mockS3.upload.mockReturnValue({
                promise: () => Promise.resolve({
                    s3Key: 'uploads/sanitization-test/file.jpg',
                    etag: 'mock-etag-sanitize',
                    location: 'https://s3.amazonaws.com/test-bucket/uploads/sanitization-test/file.jpg'
                })
            });

            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-image-data'), 'test-file.jpg')
                .field('description', '<script>alert("xss")</script>Legitimate description')
                .field('tags', 'tag1,<script>alert("xss")</script>,tag2')
                .expect(201);

            expect(response.body.success).toBe(true);
            
            // Verify that the DynamoDB put was called with sanitized data
            expect(mockDynamoDB.put).toHaveBeenCalledWith(
                expect.objectContaining({
                    Item: expect.objectContaining({
                        metadata: expect.objectContaining({
                            description: expect.not.stringContaining('<script>'),
                            tags: expect.arrayContaining([
                                expect.not.stringContaining('<script>')
                            ])
                        })
                    })
                })
            );
        });

        test('should validate file size limits', async () => {
            // Test with file that exceeds size limit
            const largeBuffer = Buffer.alloc(11 * 1024 * 1024); // 11MB (exceeds 10MB limit)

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

        test('should validate supported file types', async () => {
            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-executable-data'), {
                    filename: 'malicious.exe',
                    contentType: 'application/x-executable'
                })
                .expect(400);

            expect(response.body.success).toBe(false);
        });
    });
});