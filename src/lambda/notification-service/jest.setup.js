// Jest setup file for notification service Lambda function

// Set test environment variables
process.env.AWS_REGION = 'us-east-1';
process.env.DYNAMODB_TABLE_NAME = 'test-table';
process.env.SNS_TOPIC_ARN = 'arn:aws:sns:us-east-1:123456789012:test-topic';

// Mock AWS SDK globally
jest.mock('aws-sdk', () => {
    const mockDynamoDB = {
        get: jest.fn().mockReturnValue({
            promise: jest.fn()
        }),
        put: jest.fn().mockReturnValue({
            promise: jest.fn()
        }),
        update: jest.fn().mockReturnValue({
            promise: jest.fn()
        })
    };

    const mockSNS = {
        publish: jest.fn().mockReturnValue({
            promise: jest.fn()
        })
    };

    return {
        DynamoDB: {
            DocumentClient: jest.fn(() => mockDynamoDB)
        },
        SNS: jest.fn(() => mockSNS)
    };
});

// Suppress console output during tests unless explicitly testing it
const originalConsole = { ...console };
beforeEach(() => {
    console.log = jest.fn();
    console.error = jest.fn();
    console.warn = jest.fn();
    console.info = jest.fn();
});

afterEach(() => {
    Object.assign(console, originalConsole);
});