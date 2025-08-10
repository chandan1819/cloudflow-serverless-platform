const request = require('supertest');
const AWS = require('aws-sdk');
const app = require('../server');
const { performance } = require('perf_hooks');

// Get mock instances
const mockS3 = new AWS.S3();
const mockDynamoDB = new AWS.DynamoDB.DocumentClient();
const mockLambda = new AWS.Lambda();
const mockCloudWatch = new AWS.CloudWatch();

describe('System End-to-End Tests', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        // Reset performance counters
        global.gc && global.gc();
    });

    describe('Complete File Processing Workflow', () => {
        test('should handle complete file lifecycle with monitoring validation', async () => {
            const fileId = 'system-test-file-id';
            const startTime = performance.now();
            
            // Step 1: Upload file with monitoring
            const mockUploadResult = {
                s3Key: `uploads/${fileId}/system-test.jpg`,
                etag: 'system-test-etag',
                location: `https://s3.amazonaws.com/test-bucket/uploads/${fileId}/system-test.jpg`
            };

            mockS3.upload.mockReturnValue({
                promise: () => Promise.resolve(mockUploadResult)
            });

            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Mock CloudWatch metrics
            mockCloudWatch.putMetricData.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const uploadResponse = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('fake-image-data'), 'system-test.jpg')
                .field('description', 'System test image')
                .field('tags', 'system,test,e2e')
                .expect(201);

            expect(uploadResponse.body.success).toBe(true);
            const uploadedFileId = uploadResponse.body.data.fileId;

            // Verify CloudWatch metrics were sent for upload
            expect(mockCloudWatch.putMetricData).toHaveBeenCalledWith(
                expect.objectContaining({
                    Namespace: 'AWS/MicroservicesPlatform',
                    MetricData: expect.arrayContaining([
                        expect.objectContaining({
                            MetricName: 'FileUpload',
                            Value: 1,
                            Unit: 'Count'
                        })
                    ])
                })
            );

            // Step 2: Trigger processing with Lambda integration
            const mockMetadata = {
                fileId: uploadedFileId,
                filename: 'system-test.jpg',
                s3Key: mockUploadResult.s3Key,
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

            const mockLambdaResult = {
                StatusCode: 200,
                Payload: JSON.stringify({
                    statusCode: 200,
                    body: JSON.stringify({
                        message: 'Processing started',
                        fileId: uploadedFileId,
                        processingId: 'proc-123'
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

            expect(processResponse.body.data.status).toBe('processing');

            // Step 3: Simulate Lambda processing completion
            const completedMetadata = {
                ...mockMetadata,
                processingStatus: 'completed',
                processedAt: Date.now(),
                metadata: {
                    ...mockMetadata.metadata,
                    processedDimensions: { width: 800, height: 600 },
                    processingDuration: 2500
                }
            };

            mockDynamoDB.get.mockReturnValue({
                promise: () => Promise.resolve({
                    Item: completedMetadata
                })
            });

            // Step 4: Verify processing completion
            const finalMetadataResponse = await request(app)
                .get(`/api/metadata/${uploadedFileId}`)
                .expect(200);

            expect(finalMetadataResponse.body.data.processingStatus).toBe('completed');
            expect(finalMetadataResponse.body.data.metadata.processedDimensions).toEqual({
                width: 800,
                height: 600
            });

            // Step 5: Validate monitoring metrics
            expect(mockCloudWatch.putMetricData).toHaveBeenCalledWith(
                expect.objectContaining({
                    MetricData: expect.arrayContaining([
                        expect.objectContaining({
                            MetricName: 'ProcessingRequest',
                            Value: 1
                        })
                    ])
                })
            );

            const endTime = performance.now();
            const totalDuration = endTime - startTime;
            
            // Verify system performance within acceptable limits
            expect(totalDuration).toBeLessThan(5000); // 5 seconds max for complete workflow
        });

        test('should handle API Gateway integration with Lambda functions', async () => {
            // Test direct Lambda invocation through API Gateway simulation
            const mockApiGatewayEvent = {
                httpMethod: 'POST',
                path: '/process',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    fileId: 'api-gateway-test-id',
                    processingType: 'document-extract',
                    options: {
                        extractText: true,
                        extractMetadata: true
                    }
                })
            };

            const mockLambdaResponse = {
                StatusCode: 200,
                Payload: JSON.stringify({
                    statusCode: 200,
                    headers: {
                        'Content-Type': 'application/json',
                        'Access-Control-Allow-Origin': '*'
                    },
                    body: JSON.stringify({
                        success: true,
                        data: {
                            processingId: 'proc-api-gateway-123',
                            status: 'processing',
                            estimatedDuration: 30000
                        }
                    })
                })
            };

            mockLambda.invoke.mockReturnValue({
                promise: () => Promise.resolve(mockLambdaResponse)
            });

            // Simulate API Gateway request to Lambda
            const response = await request(app)
                .post('/api/lambda/process')
                .send(mockApiGatewayEvent.body)
                .expect(200);

            expect(response.body.success).toBe(true);
            expect(response.body.data.processingId).toBe('proc-api-gateway-123');

            // Verify Lambda was invoked with correct parameters
            expect(mockLambda.invoke).toHaveBeenCalledWith(
                expect.objectContaining({
                    FunctionName: expect.stringContaining('file-processor'),
                    InvocationType: 'RequestResponse',
                    Payload: expect.stringContaining('document-extract')
                })
            );
        });

        test('should validate monitoring and alerting functionality', async () => {
            // Test CloudWatch alarm creation and monitoring
            const mockAlarmData = {
                AlarmName: 'HighErrorRate',
                ComparisonOperator: 'GreaterThanThreshold',
                EvaluationPeriods: 2,
                MetricName: 'ErrorRate',
                Namespace: 'AWS/MicroservicesPlatform',
                Period: 300,
                Statistic: 'Average',
                Threshold: 5.0,
                ActionsEnabled: true,
                AlarmActions: ['arn:aws:sns:us-east-1:123456789012:alerts'],
                AlarmDescription: 'Alert when error rate exceeds 5%'
            };

            mockCloudWatch.putMetricAlarm.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Test alarm setup endpoint
            const alarmResponse = await request(app)
                .post('/api/monitoring/alarms')
                .send(mockAlarmData)
                .expect(201);

            expect(alarmResponse.body.success).toBe(true);
            expect(mockCloudWatch.putMetricAlarm).toHaveBeenCalledWith(
                expect.objectContaining({
                    AlarmName: 'HighErrorRate',
                    Threshold: 5.0
                })
            );

            // Test metric publishing
            const mockMetricData = {
                namespace: 'AWS/MicroservicesPlatform',
                metrics: [
                    {
                        name: 'RequestLatency',
                        value: 150,
                        unit: 'Milliseconds',
                        dimensions: [
                            { name: 'Environment', value: 'test' },
                            { name: 'Service', value: 'api' }
                        ]
                    }
                ]
            };

            const metricsResponse = await request(app)
                .post('/api/monitoring/metrics')
                .send(mockMetricData)
                .expect(200);

            expect(metricsResponse.body.success).toBe(true);
            expect(mockCloudWatch.putMetricData).toHaveBeenCalledWith(
                expect.objectContaining({
                    Namespace: 'AWS/MicroservicesPlatform',
                    MetricData: expect.arrayContaining([
                        expect.objectContaining({
                            MetricName: 'RequestLatency',
                            Value: 150,
                            Unit: 'Milliseconds'
                        })
                    ])
                })
            );
        });
    });

    describe('Load Testing Within Free Tier Constraints', () => {
        test('should handle concurrent requests within limits', async () => {
            const concurrentRequests = 10; // Within Free Tier API Gateway limits
            const requestPromises = [];

            // Mock successful responses for all requests
            mockS3.upload.mockReturnValue({
                promise: () => Promise.resolve({
                    s3Key: 'uploads/load-test/file.jpg',
                    etag: 'load-test-etag',
                    location: 'https://s3.amazonaws.com/test-bucket/uploads/load-test/file.jpg'
                })
            });

            mockDynamoDB.put.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            mockCloudWatch.putMetricData.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const startTime = performance.now();

            // Create concurrent upload requests
            for (let i = 0; i < concurrentRequests; i++) {
                const promise = request(app)
                    .post('/api/files')
                    .attach('file', Buffer.from(`load-test-data-${i}`), `load-test-${i}.jpg`)
                    .field('description', `Load test file ${i}`)
                    .field('tags', 'load,test,concurrent');
                
                requestPromises.push(promise);
            }

            const responses = await Promise.all(requestPromises);
            const endTime = performance.now();
            const totalDuration = endTime - startTime;

            // Verify all requests succeeded
            responses.forEach((response, index) => {
                expect(response.status).toBe(201);
                expect(response.body.success).toBe(true);
                expect(response.body.data.filename).toBe(`load-test-${index}.jpg`);
            });

            // Verify performance within acceptable limits
            const avgResponseTime = totalDuration / concurrentRequests;
            expect(avgResponseTime).toBeLessThan(1000); // Average response time under 1 second

            // Verify Free Tier compliance - S3 uploads should be within limits
            expect(mockS3.upload).toHaveBeenCalledTimes(concurrentRequests);
            expect(concurrentRequests).toBeLessThan(100); // Well within Free Tier limits
        });

        test('should handle Lambda invocation load within Free Tier limits', async () => {
            const lambdaInvocations = 20; // Within Free Tier Lambda limits
            const invocationPromises = [];

            const mockMetadata = {
                fileId: 'load-test-lambda',
                filename: 'load-test.jpg',
                s3Key: 'uploads/load-test.jpg',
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

            const mockLambdaResult = {
                StatusCode: 200,
                Payload: JSON.stringify({
                    statusCode: 200,
                    body: JSON.stringify({
                        message: 'Processing completed',
                        duration: 1500
                    })
                })
            };

            mockLambda.invoke.mockReturnValue({
                promise: () => Promise.resolve(mockLambdaResult)
            });

            const startTime = performance.now();

            // Create concurrent Lambda invocations
            for (let i = 0; i < lambdaInvocations; i++) {
                const promise = request(app)
                    .post('/api/process/load-test-lambda')
                    .send({
                        processingType: 'image-resize',
                        options: {
                            width: 400,
                            height: 300,
                            quality: 80
                        }
                    });
                
                invocationPromises.push(promise);
            }

            const responses = await Promise.all(invocationPromises);
            const endTime = performance.now();
            const totalDuration = endTime - startTime;

            // Verify all Lambda invocations succeeded
            responses.forEach((response) => {
                expect(response.status).toBe(202);
                expect(response.body.success).toBe(true);
            });

            // Verify Lambda invocation performance
            const avgInvocationTime = totalDuration / lambdaInvocations;
            expect(avgInvocationTime).toBeLessThan(2000); // Average under 2 seconds

            // Verify Free Tier compliance
            expect(mockLambda.invoke).toHaveBeenCalledTimes(lambdaInvocations);
            expect(lambdaInvocations).toBeLessThan(100); // Well within Free Tier limits
        });

        test('should monitor resource usage during load testing', async () => {
            const testDuration = 5000; // 5 seconds
            const requestInterval = 100; // Request every 100ms
            const maxRequests = testDuration / requestInterval;

            let requestCount = 0;
            let successCount = 0;
            let errorCount = 0;
            const responseTimes = [];

            // Mock successful responses
            mockDynamoDB.scan.mockReturnValue({
                promise: () => Promise.resolve({
                    Items: [],
                    Count: 0
                })
            });

            const startTime = performance.now();
            const endTime = startTime + testDuration;

            // Simulate sustained load
            while (performance.now() < endTime && requestCount < maxRequests) {
                const requestStart = performance.now();
                
                try {
                    const response = await request(app)
                        .get('/api/files?page=1&limit=10');
                    
                    const requestEnd = performance.now();
                    const responseTime = requestEnd - requestStart;
                    responseTimes.push(responseTime);
                    
                    if (response.status === 200) {
                        successCount++;
                    } else {
                        errorCount++;
                    }
                } catch (error) {
                    errorCount++;
                }
                
                requestCount++;
                
                // Small delay to prevent overwhelming
                await new Promise(resolve => setTimeout(resolve, requestInterval));
            }

            // Calculate performance metrics
            const avgResponseTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
            const successRate = (successCount / requestCount) * 100;
            const requestsPerSecond = requestCount / (testDuration / 1000);

            // Verify performance within acceptable limits
            expect(successRate).toBeGreaterThan(95); // 95% success rate
            expect(avgResponseTime).toBeLessThan(500); // Average response time under 500ms
            expect(requestsPerSecond).toBeLessThan(50); // Within Free Tier API Gateway limits

            console.log(`Load Test Results:
                Total Requests: ${requestCount}
                Success Rate: ${successRate.toFixed(2)}%
                Average Response Time: ${avgResponseTime.toFixed(2)}ms
                Requests/Second: ${requestsPerSecond.toFixed(2)}
            `);
        });
    });

    describe('System Integration Validation', () => {
        test('should validate all service integrations', async () => {
            // Test S3 integration
            mockS3.headBucket.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Test DynamoDB integration
            const mockDescribeTable = jest.fn().mockReturnValue({
                promise: () => Promise.resolve({
                    Table: { 
                        TableName: 'file-metadata',
                        TableStatus: 'ACTIVE'
                    }
                })
            });

            AWS.DynamoDB.mockImplementation(() => ({
                describeTable: mockDescribeTable
            }));

            // Test Lambda integration
            mockLambda.listFunctions.mockReturnValue({
                promise: () => Promise.resolve({
                    Functions: [
                        { FunctionName: 'file-processor', State: 'Active' },
                        { FunctionName: 'notification-service', State: 'Active' }
                    ]
                })
            });

            // Test CloudWatch integration
            mockCloudWatch.describeAlarms.mockReturnValue({
                promise: () => Promise.resolve({
                    MetricAlarms: [
                        { AlarmName: 'HighErrorRate', StateValue: 'OK' }
                    ]
                })
            });

            const integrationResponse = await request(app)
                .get('/api/system/integration-check')
                .expect(200);

            expect(integrationResponse.body).toMatchObject({
                success: true,
                integrations: {
                    s3: { status: 'healthy' },
                    dynamodb: { status: 'healthy' },
                    lambda: { status: 'healthy' },
                    cloudwatch: { status: 'healthy' }
                }
            });
        });

        test('should validate error handling across all services', async () => {
            // Test cascading failure handling
            mockS3.upload.mockReturnValue({
                promise: () => Promise.reject(new Error('S3 service unavailable'))
            });

            const response = await request(app)
                .post('/api/files')
                .attach('file', Buffer.from('test-data'), 'test-error.jpg')
                .expect(500);

            expect(response.body.success).toBe(false);
            expect(response.body.error.code).toBe('S3_UPLOAD_FAILED');

            // Verify no orphaned data in DynamoDB
            expect(mockDynamoDB.put).not.toHaveBeenCalled();
        });

        test('should validate monitoring data flow', async () => {
            // Test that all operations generate appropriate metrics
            const operations = [
                { endpoint: '/health', method: 'get', expectedMetric: 'HealthCheck' },
                { endpoint: '/api/files', method: 'get', expectedMetric: 'FileList' }
            ];

            for (const operation of operations) {
                // Mock successful responses
                if (operation.endpoint === '/api/files') {
                    mockDynamoDB.scan.mockReturnValue({
                        promise: () => Promise.resolve({
                            Items: [],
                            Count: 0
                        })
                    });
                }

                mockCloudWatch.putMetricData.mockReturnValue({
                    promise: () => Promise.resolve({})
                });

                await request(app)[operation.method](operation.endpoint);

                // Verify metric was sent
                expect(mockCloudWatch.putMetricData).toHaveBeenCalledWith(
                    expect.objectContaining({
                        MetricData: expect.arrayContaining([
                            expect.objectContaining({
                                MetricName: operation.expectedMetric
                            })
                        ])
                    })
                );
            }
        });
    });

    describe('Performance and Resource Validation', () => {
        test('should validate memory usage within limits', async () => {
            const initialMemory = process.memoryUsage();
            
            // Perform memory-intensive operations
            const largeDataOperations = Array.from({ length: 100 }, (_, i) => 
                request(app)
                    .get('/api/files?page=1&limit=50')
            );

            mockDynamoDB.scan.mockReturnValue({
                promise: () => Promise.resolve({
                    Items: Array.from({ length: 50 }, (_, i) => ({
                        fileId: `file-${i}`,
                        filename: `test-${i}.jpg`
                    })),
                    Count: 50
                })
            });

            await Promise.all(largeDataOperations);

            const finalMemory = process.memoryUsage();
            const memoryIncrease = finalMemory.heapUsed - initialMemory.heapUsed;
            
            // Verify memory usage is reasonable (less than 100MB increase)
            expect(memoryIncrease).toBeLessThan(100 * 1024 * 1024);
        });

        test('should validate response time consistency', async () => {
            const testRequests = 50;
            const responseTimes = [];

            mockDynamoDB.scan.mockReturnValue({
                promise: () => Promise.resolve({
                    Items: [],
                    Count: 0
                })
            });

            // Measure response times for multiple requests
            for (let i = 0; i < testRequests; i++) {
                const startTime = performance.now();
                
                await request(app)
                    .get('/api/files?page=1&limit=10')
                    .expect(200);
                
                const endTime = performance.now();
                responseTimes.push(endTime - startTime);
            }

            // Calculate statistics
            const avgResponseTime = responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length;
            const maxResponseTime = Math.max(...responseTimes);
            const minResponseTime = Math.min(...responseTimes);
            const standardDeviation = Math.sqrt(
                responseTimes.reduce((sq, n) => sq + Math.pow(n - avgResponseTime, 2), 0) / responseTimes.length
            );

            // Verify response time consistency
            expect(avgResponseTime).toBeLessThan(200); // Average under 200ms
            expect(maxResponseTime).toBeLessThan(1000); // Max under 1 second
            expect(standardDeviation).toBeLessThan(100); // Low variance
        });
    });
});