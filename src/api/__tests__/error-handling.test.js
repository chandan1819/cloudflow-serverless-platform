const request = require('supertest');
const AWS = require('aws-sdk');
const app = require('../server');

// Get mock instances
const mockS3 = new AWS.S3();
const mockDynamoDB = new AWS.DynamoDB.DocumentClient();
const mockLambda = new AWS.Lambda();

describe('Error Handling and Edge Cases', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('Input Validation', () => {
        test('should validate pagination parameters', async () => {
            // Test negative page number
            let response = await request(app)
                .get('/api/files?page=-1&limit=10')
                .expect(400);
            expect(response.body.success).toBe(false);

            // Test zero page number
            response = await request(app)
                .get('/api/files?page=0&limit=10')
                .expect(400);
            expect(response.body.success).toBe(false);

            // Test excessive limit
            response = await request(app)
                .get('/api/files?page=1&limit=1000')
                .expect(400);
            expect(response.body.success).toBe(false);

            // Test invalid status filter
            response = await request(app)
                .get('/api/files?page=1&limit=10&status=invalid-status')
                .expect(400);
            expect(response.body.success).toBe(false);
        });

        test('should validate file ID format', async () => {
            // Test with invalid UUID format
            const response = await request(app)
                .get('/api/metadata/not-a-valid-uuid')
                .expect(400);

            expect(response.body.success).toBe(false);
        });

        test('should validate processing request parameters', async () => {
            const mockMetadata = {
                fileId: 'valid-file-id',
                filename: 'test.jpg',
                s3Key: 'uploads/test.jpg'
            };

            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({ Item: mockMetadata })
            });

            // Test missing processingType
            let response = await request(app)
                .post('/api/process/550e8400-e29b-41d4-a716-446655440000')
                .send({
                    options: { width: 800 }
                })
                .expect(400);
            expect(response.body.success).toBe(false);

            // Test invalid processingType
            response = await request(app)
                .post('/api/process/550e8400-e29b-41d4-a716-446655440000')
                .send({
                    processingType: 'invalid-type',
                    options: {}
                })
                .expect(400);
            expect(response.body.success).toBe(false);
        });
    });

    describe('AWS Service Failures', () => {
        test('should handle S3 service timeouts', async () => {
            mockS3.upload.mockReturnValue({
                promise: () => Promise.reject(new Error('RequestTimeout: Your socket connection to the server was not read from or written to within the timeout period'))
            });

            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-data'), 'test.jpg')
                .expect(500);

            expect(response.body.success).toBe(false);
        });

        test('should handle DynamoDB throttling', async () => {
            mockDynamoDB.scan.mockReturnValue({
                promise: () => Promise.reject(new Error('ProvisionedThroughputExceededException: The level of configured provisioned throughput for the table was exceeded'))
            });

            const response = await request(app)
                .get('/api/files?page=1&limit=10')
                .expect(500);

            expect(response.body.success).toBe(false);
        });

        test('should handle Lambda cold start timeouts', async () => {
            const mockMetadata = {
                fileId: 'test-file-id',
                filename: 'test.jpg',
                s3Key: 'uploads/test.jpg'
            };

            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({ Item: mockMetadata })
            });

            mockDynamoDB.update.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            mockLambda.invoke.mockReturnValue({
                promise: () => Promise.reject(new Error('Task timed out after 30.00 seconds'))
            });

            const response = await request(app)
                .post('/api/process/550e8400-e29b-41d4-a716-446655440000')
                .send({
                    processingType: 'image-resize',
                    options: { width: 800 }
                })
                .expect(500);

            expect(response.body.success).toBe(false);
        });

        test('should handle AWS credential errors', async () => {
            mockS3.upload.mockReturnValue({
                promise: () => Promise.reject(new Error('InvalidAccessKeyId: The AWS Access Key Id you provided does not exist in our records'))
            });

            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-data'), 'test.jpg')
                .expect(500);

            expect(response.body.success).toBe(false);
        });
    });

    describe('Resource Not Found Scenarios', () => {
        test('should handle file not found in DynamoDB', async () => {
            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({}) // Empty response
            });

            const response = await request(app)
                .get('/api/metadata/550e8400-e29b-41d4-a716-446655440000')
                .expect(404);

            expect(response.body.success).toBe(false);
        });

        test('should handle S3 object not found', async () => {
            const mockMetadata = {
                fileId: 'test-file-id',
                filename: 'test.jpg',
                s3Key: 'uploads/deleted-file.jpg'
            };

            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({ Item: mockMetadata })
            });

            mockS3.headObject.mockReturnValue({
                promise: () => Promise.reject(new Error('NoSuchKey: The specified key does not exist'))
            });

            const response = await request(app)
                .get('/api/metadata/550e8400-e29b-41d4-a716-446655440000')
                .expect(200);

            // Should still return metadata but without S3 metadata
            expect(response.body.success).toBe(true);
            expect(response.body.data.s3Metadata).toBeUndefined();
        });

        test('should handle processing request for non-existent file', async () => {
            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({}) // File not found
            });

            const response = await request(app)
                .post('/api/process/550e8400-e29b-41d4-a716-446655440000')
                .send({
                    processingType: 'image-resize',
                    options: { width: 800 }
                })
                .expect(404);

            expect(response.body.success).toBe(false);
        });
    });

    describe('Malformed Requests', () => {
        test('should handle malformed JSON in request body', async () => {
            const response = await request(app)
                .post('/api/process/550e8400-e29b-41d4-a716-446655440000')
                .set('Content-Type', 'application/json')
                .send('{"invalid": json}')
                .expect(400);

            expect(response.body.success).toBe(false);
        });

        test('should handle missing Content-Type header for file upload', async () => {
            const response = await request(app)
                .post('/api/files')
                .send('raw-data-without-multipart')
                .expect(400);

            expect(response.body.success).toBe(false);
        });

        test('should handle empty file upload', async () => {
            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.alloc(0), 'empty-file.txt')
                .expect(400);

            expect(response.body.success).toBe(false);
        });
    });

    describe('Rate Limiting and Resource Exhaustion', () => {
        test('should handle concurrent request overload gracefully', async () => {
            // Mock DynamoDB to simulate resource exhaustion
            mockDynamoDB.scan.mockReturnValue({
                promise: () => Promise.reject(new Error('ServiceUnavailable: Service is temporarily unavailable'))
            });

            // Create multiple concurrent requests
            const requests = Array.from({ length: 10 }, () =>
                request(app).get('/api/files?page=1&limit=10')
            );

            const responses = await Promise.allSettled(requests);

            // All requests should fail gracefully with 500 status
            responses.forEach(result => {
                if (result.status === 'fulfilled') {
                    expect(result.value.status).toBe(500);
                    expect(result.value.body.success).toBe(false);
                }
            });
        });

        test('should handle memory exhaustion during file processing', async () => {
            const mockMetadata = {
                fileId: 'large-file-id',
                filename: 'huge-image.jpg',
                s3Key: 'uploads/huge-image.jpg'
            };

            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({ Item: mockMetadata })
            });

            mockDynamoDB.update.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            mockLambda.invoke.mockReturnValue({
                promise: () => Promise.reject(new Error('Runtime.ExitError: RequestId: abc123 Error: Runtime exited with error: exit status 137'))
            });

            const response = await request(app)
                .post('/api/process/550e8400-e29b-41d4-a716-446655440000')
                .send({
                    processingType: 'image-resize',
                    options: { width: 4000, height: 4000 }
                })
                .expect(500);

            expect(response.body.success).toBe(false);
        });
    });

    describe('Security Edge Cases', () => {
        test('should reject files with malicious filenames', async () => {
            const maliciousFilenames = [
                '../../../etc/passwd',
                '..\\..\\windows\\system32\\config\\sam',
                'file.jpg.exe',
                'file<script>alert("xss")</script>.jpg'
            ];

            for (const filename of maliciousFilenames) {
                mockS3.upload.mockReturnValue({
                    promise: () => Promise.resolve({
                        s3Key: 'uploads/safe-key.jpg',
                        etag: 'mock-etag',
                        location: 'https://s3.amazonaws.com/test-bucket/uploads/safe-key.jpg'
                    })
                });

                mockDynamoDB.put.mockReturnValue({
                    promise: () => Promise.resolve({})
                });

                const response = await request(app)
                    .post('/api/files')
                    .attach('file', Buffer.from('fake-data'), filename)
                    .expect(201);

                // Verify filename was sanitized
                expect(response.body.data.filename).not.toContain('../');
                expect(response.body.data.filename).not.toContain('..\\');
                expect(response.body.data.filename).not.toContain('<script>');
            }
        });

        test('should sanitize metadata fields', async () => {
            mockS3.upload.mockReturnValue({
                promise: () => Promise.resolve({
                    s3Key: 'uploads/test.jpg',
                    etag: 'mock-etag',
                    location: 'https://s3.amazonaws.com/test-bucket/uploads/test.jpg'
                })
            });

            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-data'), 'test.jpg')
                .field('description', '<script>alert("xss")</script>Legitimate description')
                .field('tags', 'tag1,<img src=x onerror=alert("xss")>,tag2')
                .expect(201);

            expect(response.body.success).toBe(true);

            // Verify sanitization occurred in DynamoDB call
            const putCall = mockDynamoDB.put.mock.calls[0][0];
            expect(putCall.Item.metadata.description).not.toContain('<script>');
            expect(putCall.Item.metadata.tags.join(',')).not.toContain('<img');
        });
    });

    describe('Network and Infrastructure Failures', () => {
        test('should handle DNS resolution failures', async () => {
            mockS3.upload.mockReturnValue({
                promise: () => Promise.reject(new Error('getaddrinfo ENOTFOUND s3.amazonaws.com'))
            });

            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-data'), 'test.jpg')
                .expect(500);

            expect(response.body.success).toBe(false);
        });

        test('should handle SSL/TLS certificate errors', async () => {
            mockS3.upload.mockReturnValue({
                promise: () => Promise.reject(new Error('unable to verify the first certificate'))
            });

            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-data'), 'test.jpg')
                .expect(500);

            expect(response.body.success).toBe(false);
        });

        test('should handle connection reset errors', async () => {
            mockDynamoDB.scan.mockReturnValue({
                promise: () => Promise.reject(new Error('ECONNRESET: Connection reset by peer'))
            });

            const response = await request(app)
                .get('/api/files?page=1&limit=10')
                .expect(500);

            expect(response.body.success).toBe(false);
        });
    });
});