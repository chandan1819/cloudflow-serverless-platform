// Mock AWS SDK before requiring the module
const mockDynamoDB = {
    get: jest.fn(),
    put: jest.fn(),
    update: jest.fn()
};

const mockSNS = {
    publish: jest.fn()
};

jest.mock('aws-sdk', () => ({
    DynamoDB: {
        DocumentClient: jest.fn(() => mockDynamoDB)
    },
    SNS: jest.fn(() => mockSNS)
}));

// Mock https module
const mockRequest = {
    write: jest.fn(),
    end: jest.fn(),
    on: jest.fn()
};

jest.mock('https', () => ({
    request: jest.fn(() => mockRequest)
}));

const https = require('https');
const {
    handler,
    handleDynamoDBStream,
    handleSNSEvent,
    handleApiGatewayEvent,
    sendProcessingNotification,
    sendCustomNotification,
    sendWebhookNotification,
    processSNSMessage,
    updateNotificationStatus
} = require('../index');

// Mock environment variables
process.env.DYNAMODB_TABLE_NAME = 'test-table';
process.env.SNS_TOPIC_ARN = 'arn:aws:sns:us-east-1:123456789012:test-topic';

describe('Notification Service Lambda Function', () => {
    beforeEach(() => {
        // Clear all mocks before each test
        jest.clearAllMocks();
        
        // Mock console methods
        console.log = jest.fn();
        console.error = jest.fn();
        console.warn = jest.fn();
    });

    describe('handler', () => {
        test('should handle DynamoDB stream event', async () => {
            const dynamoEvent = {
                Records: [{
                    eventSource: 'aws:dynamodb',
                    eventName: 'MODIFY',
                    dynamodb: {
                        NewImage: {
                            file_id: { S: 'test-id' },
                            filename: { S: 'test-file.jpg' },
                            processing_status: { S: 'completed' }
                        }
                    }
                }]
            };

            // Mock SNS publish
            mockSNS.publish.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Mock DynamoDB update
            mockDynamoDB.update.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await handler(dynamoEvent);

            expect(result.statusCode).toBe(200);
            expect(JSON.parse(result.body).message).toBe('DynamoDB stream processing completed');
        });

        test('should handle SNS event', async () => {
            const snsEvent = {
                Records: [{
                    EventSource: 'aws:sns',
                    Sns: {
                        MessageId: 'test-message-id',
                        Subject: 'Test Subject',
                        Message: JSON.stringify({ test: 'data' })
                    }
                }]
            };

            const result = await handler(snsEvent);

            expect(result.statusCode).toBe(200);
            expect(JSON.parse(result.body).message).toBe('SNS event processing completed');
        });

        test('should handle API Gateway event', async () => {
            const apiEvent = {
                httpMethod: 'POST',
                path: '/api/notify',
                body: JSON.stringify({
                    type: 'test',
                    message: 'Test notification'
                })
            };

            // Mock SNS publish
            mockSNS.publish.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await handler(apiEvent);

            expect(result.statusCode).toBe(200);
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
            // Create an event that will cause a JSON parsing error
            const malformedEvent = {
                Records: [{
                    EventSource: 'aws:sns',
                    Sns: {
                        MessageId: 'test-message-id',
                        Subject: 'Test Subject',
                        Message: 'invalid-json-that-will-cause-error'
                    }
                }]
            };

            const result = await handler(malformedEvent);

            expect(result.statusCode).toBe(200);
            const body = JSON.parse(result.body);
            expect(body.results[0].status).toBe('error');
        });
    });

    describe('handleDynamoDBStream', () => {
        test('should process INSERT events with completed status', async () => {
            const event = {
                Records: [{
                    eventName: 'INSERT',
                    eventID: 'test-event-id',
                    dynamodb: {
                        NewImage: {
                            file_id: { S: 'test-id' },
                            filename: { S: 'test-file.jpg' },
                            processing_status: { S: 'completed' }
                        }
                    }
                }]
            };

            // Mock SNS publish
            mockSNS.publish.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Mock DynamoDB update
            mockDynamoDB.update.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await handleDynamoDBStream(event);

            expect(result.statusCode).toBe(200);
            const body = JSON.parse(result.body);
            expect(body.results).toHaveLength(1);
            expect(body.results[0].status).toBe('success');
        });

        test('should ignore events with processing status', async () => {
            const event = {
                Records: [{
                    eventName: 'MODIFY',
                    eventID: 'test-event-id',
                    dynamodb: {
                        NewImage: {
                            file_id: { S: 'test-id' },
                            filename: { S: 'test-file.jpg' },
                            processing_status: { S: 'processing' }
                        }
                    }
                }]
            };

            const result = await handleDynamoDBStream(event);

            expect(result.statusCode).toBe(200);
            const body = JSON.parse(result.body);
            expect(body.results).toHaveLength(0);
        });
    });

    describe('sendProcessingNotification', () => {
        test('should send notification successfully', async () => {
            // Mock SNS publish
            mockSNS.publish.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            // Mock DynamoDB update
            mockDynamoDB.update.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await sendProcessingNotification('test-id', 'test-file.jpg', 'completed');

            expect(result.status).toBe('success');
            expect(result.file_id).toBe('test-id');
        });

        test('should work without SNS topic configured', async () => {
            // Temporarily remove SNS topic
            const originalTopic = process.env.SNS_TOPIC_ARN;
            process.env.SNS_TOPIC_ARN = '';

            // Mock DynamoDB update
            mockDynamoDB.update.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await sendProcessingNotification('test-id', 'test-file.jpg', 'completed');

            expect(result.status).toBe('success');

            // Restore SNS topic
            process.env.SNS_TOPIC_ARN = originalTopic;
        });
    });

    describe('sendCustomNotification', () => {
        test('should send custom notification successfully', async () => {
            const notificationData = {
                type: 'alert',
                message: 'Test alert',
                recipient: 'test@example.com'
            };

            // Mock SNS publish
            mockSNS.publish.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await sendCustomNotification(notificationData);

            expect(result.statusCode).toBe(200);
            const body = JSON.parse(result.body);
            expect(body.message).toBe('Notification sent successfully');
        });

        test('should return error for missing message', async () => {
            const notificationData = {
                type: 'alert',
                recipient: 'test@example.com'
                // Missing message
            };

            const result = await sendCustomNotification(notificationData);

            expect(result.statusCode).toBe(400);
            const body = JSON.parse(result.body);
            expect(body.error).toBe('Missing message');
        });

        test('should send webhook notification when URL provided', async () => {
            const notificationData = {
                type: 'alert',
                message: 'Test alert',
                webhook_url: 'https://example.com/webhook'
            };

            // Mock https request
            const mockResponse = {
                statusCode: 200,
                on: jest.fn((event, callback) => {
                    if (event === 'data') {
                        callback('response data');
                    } else if (event === 'end') {
                        callback();
                    }
                })
            };

            https.request.mockImplementation((options, callback) => {
                callback(mockResponse);
                return mockRequest;
            });

            // Mock SNS publish
            mockSNS.publish.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            const result = await sendCustomNotification(notificationData);

            expect(result.statusCode).toBe(200);
            expect(https.request).toHaveBeenCalled();
        });
    });

    describe('sendWebhookNotification', () => {
        test('should send webhook notification successfully', async () => {
            const notification = {
                type: 'test',
                message: 'Test notification'
            };

            // Mock https request
            const mockResponse = {
                statusCode: 200,
                on: jest.fn((event, callback) => {
                    if (event === 'data') {
                        callback('response data');
                    } else if (event === 'end') {
                        callback();
                    }
                })
            };

            https.request.mockImplementation((options, callback) => {
                callback(mockResponse);
                return mockRequest;
            });

            const result = await sendWebhookNotification('https://example.com/webhook', notification);

            expect(https.request).toHaveBeenCalled();
            expect(mockRequest.write).toHaveBeenCalled();
            expect(mockRequest.end).toHaveBeenCalled();
        });

        test('should handle webhook request errors', async () => {
            const notification = {
                type: 'test',
                message: 'Test notification'
            };

            // Mock https request to emit error
            mockRequest.on.mockImplementation((event, callback) => {
                if (event === 'error') {
                    callback(new Error('Network error'));
                }
            });

            https.request.mockImplementation(() => {
                return mockRequest;
            });

            await expect(sendWebhookNotification('https://example.com/webhook', notification))
                .rejects.toThrow('Network error');
        });
    });

    describe('updateNotificationStatus', () => {
        test('should update notification status successfully', async () => {
            // Mock DynamoDB update
            mockDynamoDB.update.mockReturnValue({
                promise: () => Promise.resolve({})
            });

            await updateNotificationStatus('test-id', 'sent');

            expect(mockDynamoDB.update).toHaveBeenCalled();
        });

        test('should handle DynamoDB errors gracefully', async () => {
            // Mock DynamoDB update to throw error
            mockDynamoDB.update.mockReturnValue({
                promise: () => Promise.reject(new Error('DynamoDB error'))
            });

            // Should not throw error (errors are logged but not thrown)
            await updateNotificationStatus('test-id', 'sent');
        });
    });
});