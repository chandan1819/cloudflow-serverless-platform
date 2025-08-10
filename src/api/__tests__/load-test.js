const request = require('supertest');
const AWS = require('aws-sdk');
const app = require('../server');
const { performance } = require('perf_hooks');

// Mock AWS services for load testing
jest.mock('aws-sdk');

describe('Load Testing Suite', () => {
    let mockS3, mockDynamoDB, mockLambda, mockCloudWatch;

    beforeAll(() => {
        // Initialize mocks
        mockS3 = new AWS.S3();
        mockDynamoDB = new AWS.DynamoDB.DocumentClient();
        mockLambda = new AWS.Lambda();
        mockCloudWatch = new AWS.CloudWatch();

        // Setup default mock responses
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

        mockDynamoDB.scan.mockReturnValue({
            promise: () => Promise.resolve({
                Items: [],
                Count: 0
            })
        });

        mockCloudWatch.putMetricData.mockReturnValue({
            promise: () => Promise.resolve({})
        });
    });

    beforeEach(() => {
        jest.clearAllMocks();
    });

    describe('API Endpoint Load Testing', () => {
        test('should handle sustained load on file listing endpoint', async () => {
            const testDuration = 10000; // 10 seconds
            const targetRPS = 10; // 10 requests per second (within Free Tier)
            const interval = 1000 / targetRPS;
            
            const results = {
                totalRequests: 0,
                successfulRequests: 0,
                failedRequests: 0,
                responseTimes: [],
                errors: []
            };

            const startTime = performance.now();
            const endTime = startTime + testDuration;

            console.log(`Starting load test: ${targetRPS} RPS for ${testDuration/1000} seconds`);

            while (performance.now() < endTime) {
                const requestStart = performance.now();
                
                try {
                    const response = await request(app)
                        .get('/api/files?page=1&limit=10');
                    
                    const requestEnd = performance.now();
                    const responseTime = requestEnd - requestStart;
                    
                    results.totalRequests++;
                    results.responseTimes.push(responseTime);
                    
                    if (response.status === 200) {
                        results.successfulRequests++;
                    } else {
                        results.failedRequests++;
                        results.errors.push({
                            status: response.status,
                            error: response.body.error
                        });
                    }
                } catch (error) {
                    results.totalRequests++;
                    results.failedRequests++;
                    results.errors.push({
                        error: error.message
                    });
                }

                // Wait for next request interval
                await new Promise(resolve => setTimeout(resolve, interval));
            }

            // Calculate statistics
            const avgResponseTime = results.responseTimes.reduce((a, b) => a + b, 0) / results.responseTimes.length;
            const maxResponseTime = Math.max(...results.responseTimes);
            const minResponseTime = Math.min(...results.responseTimes);
            const successRate = (results.successfulRequests / results.totalRequests) * 100;
            const actualRPS = results.totalRequests / (testDuration / 1000);

            console.log(`Load Test Results:
                Total Requests: ${results.totalRequests}
                Successful: ${results.successfulRequests}
                Failed: ${results.failedRequests}
                Success Rate: ${successRate.toFixed(2)}%
                Actual RPS: ${actualRPS.toFixed(2)}
                Avg Response Time: ${avgResponseTime.toFixed(2)}ms
                Min Response Time: ${minResponseTime.toFixed(2)}ms
                Max Response Time: ${maxResponseTime.toFixed(2)}ms
            `);

            // Assertions for load test success
            expect(successRate).toBeGreaterThan(95); // 95% success rate
            expect(avgResponseTime).toBeLessThan(500); // Average response time under 500ms
            expect(actualRPS).toBeGreaterThan(targetRPS * 0.8); // At least 80% of target RPS
            expect(results.totalRequests).toBeGreaterThan(50); // Minimum number of requests
        });

        test('should handle concurrent file uploads within Free Tier limits', async () => {
            const concurrentUploads = 5; // Conservative number for Free Tier
            const fileSize = 1024; // 1KB files
            const uploadPromises = [];

            console.log(`Testing ${concurrentUploads} concurrent file uploads`);

            const startTime = performance.now();

            // Create concurrent upload requests
            for (let i = 0; i < concurrentUploads; i++) {
                const uploadPromise = request(app)
                    .post('/api/files')
                    .attach('file', Buffer.alloc(fileSize, `data-${i}`), `concurrent-test-${i}.jpg`)
                    .field('description', `Concurrent upload test ${i}`)
                    .field('tags', 'concurrent,load,test');
                
                uploadPromises.push(uploadPromise);
            }

            const responses = await Promise.all(uploadPromises);
            const endTime = performance.now();
            const totalDuration = endTime - startTime;

            // Analyze results
            const successfulUploads = responses.filter(res => res.status === 201).length;
            const failedUploads = responses.filter(res => res.status !== 201).length;
            const avgUploadTime = totalDuration / concurrentUploads;

            console.log(`Concurrent Upload Results:
                Total Uploads: ${concurrentUploads}
                Successful: ${successfulUploads}
                Failed: ${failedUploads}
                Success Rate: ${(successfulUploads/concurrentUploads*100).toFixed(2)}%
                Total Duration: ${totalDuration.toFixed(2)}ms
                Avg Upload Time: ${avgUploadTime.toFixed(2)}ms
            `);

            // Verify all uploads succeeded
            expect(successfulUploads).toBe(concurrentUploads);
            expect(failedUploads).toBe(0);
            expect(avgUploadTime).toBeLessThan(2000); // Average upload time under 2 seconds

            // Verify S3 upload was called for each file
            expect(mockS3.upload).toHaveBeenCalledTimes(concurrentUploads);
            expect(mockDynamoDB.put).toHaveBeenCalledTimes(concurrentUploads);
        });

        test('should handle Lambda invocation load within Free Tier constraints', async () => {
            const lambdaInvocations = 10; // Conservative for Free Tier
            const mockLambdaResult = {
                StatusCode: 200,
                Payload: JSON.stringify({
                    statusCode: 200,
                    body: JSON.stringify({
                        message: 'Processing completed',
                        processingId: 'load-test-proc'
                    })
                })
            };

            mockLambda.invoke.mockReturnValue({
                promise: () => Promise.resolve(mockLambdaResult)
            });

            const invocationPromises = [];
            const startTime = performance.now();

            console.log(`Testing ${lambdaInvocations} Lambda invocations`);

            // Create concurrent Lambda invocations
            for (let i = 0; i < lambdaInvocations; i++) {
                const invocationPromise = request(app)
                    .post('/api/lambda/process')
                    .send({
                        fileId: `load-test-file-${i}`,
                        processingType: 'image-resize',
                        options: {
                            width: 400,
                            height: 300
                        }
                    });
                
                invocationPromises.push(invocationPromise);
            }

            const responses = await Promise.all(invocationPromises);
            const endTime = performance.now();
            const totalDuration = endTime - startTime;

            // Analyze results
            const successfulInvocations = responses.filter(res => res.status === 200).length;
            const failedInvocations = responses.filter(res => res.status !== 200).length;
            const avgInvocationTime = totalDuration / lambdaInvocations;

            console.log(`Lambda Invocation Load Test Results:
                Total Invocations: ${lambdaInvocations}
                Successful: ${successfulInvocations}
                Failed: ${failedInvocations}
                Success Rate: ${(successfulInvocations/lambdaInvocations*100).toFixed(2)}%
                Total Duration: ${totalDuration.toFixed(2)}ms
                Avg Invocation Time: ${avgInvocationTime.toFixed(2)}ms
            `);

            expect(successfulInvocations).toBe(lambdaInvocations);
            expect(avgInvocationTime).toBeLessThan(3000); // Average under 3 seconds
            expect(mockLambda.invoke).toHaveBeenCalledTimes(lambdaInvocations);
        });
    });

    describe('Memory and Resource Load Testing', () => {
        test('should maintain stable memory usage under load', async () => {
            const iterations = 100;
            const memorySnapshots = [];

            console.log(`Testing memory stability over ${iterations} iterations`);

            // Take initial memory snapshot
            const initialMemory = process.memoryUsage();
            memorySnapshots.push(initialMemory);

            // Perform memory-intensive operations
            for (let i = 0; i < iterations; i++) {
                // Create some temporary data
                const tempData = new Array(1000).fill(0).map((_, idx) => ({
                    id: idx,
                    data: `test-data-${i}-${idx}`,
                    timestamp: Date.now()
                }));

                // Make API request
                await request(app)
                    .get('/api/files?page=1&limit=50');

                // Take memory snapshot every 10 iterations
                if (i % 10 === 0) {
                    const currentMemory = process.memoryUsage();
                    memorySnapshots.push(currentMemory);
                }

                // Clear temp data
                tempData.length = 0;
            }

            // Force garbage collection if available
            if (global.gc) {
                global.gc();
            }

            // Take final memory snapshot
            const finalMemory = process.memoryUsage();
            memorySnapshots.push(finalMemory);

            // Analyze memory usage
            const memoryIncrease = finalMemory.heapUsed - initialMemory.heapUsed;
            const maxHeapUsed = Math.max(...memorySnapshots.map(snap => snap.heapUsed));
            const memoryIncreasePercentage = (memoryIncrease / initialMemory.heapUsed) * 100;

            console.log(`Memory Usage Analysis:
                Initial Heap: ${(initialMemory.heapUsed / 1024 / 1024).toFixed(2)} MB
                Final Heap: ${(finalMemory.heapUsed / 1024 / 1024).toFixed(2)} MB
                Max Heap: ${(maxHeapUsed / 1024 / 1024).toFixed(2)} MB
                Memory Increase: ${(memoryIncrease / 1024 / 1024).toFixed(2)} MB
                Increase Percentage: ${memoryIncreasePercentage.toFixed(2)}%
            `);

            // Memory should not increase by more than 50MB or 100%
            expect(memoryIncrease).toBeLessThan(50 * 1024 * 1024); // 50MB
            expect(memoryIncreasePercentage).toBeLessThan(100); // 100%
        });

        test('should handle high-frequency requests without degradation', async () => {
            const requestCount = 200;
            const batchSize = 10;
            const responseTimes = [];

            console.log(`Testing ${requestCount} requests in batches of ${batchSize}`);

            // Process requests in batches to avoid overwhelming the system
            for (let batch = 0; batch < requestCount / batchSize; batch++) {
                const batchPromises = [];
                const batchStartTime = performance.now();

                for (let i = 0; i < batchSize; i++) {
                    const requestPromise = request(app)
                        .get('/health')
                        .then(response => {
                            const requestEndTime = performance.now();
                            return {
                                status: response.status,
                                responseTime: requestEndTime - batchStartTime
                            };
                        });
                    
                    batchPromises.push(requestPromise);
                }

                const batchResults = await Promise.all(batchPromises);
                responseTimes.push(...batchResults.map(result => result.responseTime));

                // Small delay between batches
                await new Promise(resolve => setTimeout(resolve, 100));
            }

            // Analyze response time trends
            const firstQuarter = responseTimes.slice(0, Math.floor(responseTimes.length / 4));
            const lastQuarter = responseTimes.slice(-Math.floor(responseTimes.length / 4));

            const avgFirstQuarter = firstQuarter.reduce((a, b) => a + b, 0) / firstQuarter.length;
            const avgLastQuarter = lastQuarter.reduce((a, b) => a + b, 0) / lastQuarter.length;
            const degradationPercentage = ((avgLastQuarter - avgFirstQuarter) / avgFirstQuarter) * 100;

            console.log(`Performance Degradation Analysis:
                Total Requests: ${requestCount}
                Avg Response Time (First Quarter): ${avgFirstQuarter.toFixed(2)}ms
                Avg Response Time (Last Quarter): ${avgLastQuarter.toFixed(2)}ms
                Performance Degradation: ${degradationPercentage.toFixed(2)}%
            `);

            // Performance should not degrade by more than 50%
            expect(degradationPercentage).toBeLessThan(50);
            expect(avgLastQuarter).toBeLessThan(1000); // Last quarter should still be under 1 second
        });
    });

    describe('Free Tier Compliance Validation', () => {
        test('should validate request rates stay within API Gateway Free Tier limits', async () => {
            // API Gateway Free Tier: 1 million requests per month
            // That's approximately 385 requests per minute or 6.4 requests per second
            const maxRPS = 6; // Conservative limit
            const testDuration = 5000; // 5 seconds
            const expectedMaxRequests = Math.floor((testDuration / 1000) * maxRPS);

            let requestCount = 0;
            const startTime = performance.now();
            const endTime = startTime + testDuration;

            console.log(`Testing Free Tier compliance: Max ${maxRPS} RPS for ${testDuration/1000} seconds`);

            while (performance.now() < endTime && requestCount < expectedMaxRequests) {
                await request(app).get('/health');
                requestCount++;
                
                // Ensure we don't exceed the rate limit
                const elapsed = performance.now() - startTime;
                const expectedRequests = Math.floor((elapsed / 1000) * maxRPS);
                
                if (requestCount >= expectedRequests) {
                    await new Promise(resolve => setTimeout(resolve, 100));
                }
            }

            const actualDuration = performance.now() - startTime;
            const actualRPS = requestCount / (actualDuration / 1000);

            console.log(`Free Tier Compliance Results:
                Target RPS: ${maxRPS}
                Actual RPS: ${actualRPS.toFixed(2)}
                Total Requests: ${requestCount}
                Duration: ${actualDuration.toFixed(2)}ms
            `);

            expect(actualRPS).toBeLessThanOrEqual(maxRPS * 1.1); // Allow 10% tolerance
            expect(requestCount).toBeLessThanOrEqual(expectedMaxRequests);
        });

        test('should validate Lambda invocations stay within Free Tier limits', async () => {
            // Lambda Free Tier: 1 million requests per month
            // Conservative test: 20 invocations (well within limits)
            const maxInvocations = 20;
            const mockLambdaResult = {
                StatusCode: 200,
                Payload: JSON.stringify({
                    statusCode: 200,
                    body: JSON.stringify({ message: 'Success' })
                })
            };

            mockLambda.invoke.mockReturnValue({
                promise: () => Promise.resolve(mockLambdaResult)
            });

            console.log(`Testing Lambda Free Tier compliance: ${maxInvocations} invocations`);

            const invocationPromises = [];
            for (let i = 0; i < maxInvocations; i++) {
                const promise = request(app)
                    .post('/api/lambda/process')
                    .send({
                        fileId: `free-tier-test-${i}`,
                        processingType: 'image-resize',
                        options: { width: 100, height: 100 }
                    });
                
                invocationPromises.push(promise);
            }

            const responses = await Promise.all(invocationPromises);
            const successfulInvocations = responses.filter(res => res.status === 200).length;

            console.log(`Lambda Free Tier Test Results:
                Total Invocations: ${maxInvocations}
                Successful: ${successfulInvocations}
                Success Rate: ${(successfulInvocations/maxInvocations*100).toFixed(2)}%
            `);

            expect(successfulInvocations).toBe(maxInvocations);
            expect(mockLambda.invoke).toHaveBeenCalledTimes(maxInvocations);
            
            // Verify we're well within Free Tier limits
            expect(maxInvocations).toBeLessThan(1000); // Much less than monthly limit
        });
    });
});