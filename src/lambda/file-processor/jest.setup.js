// Jest setup file for file processor Lambda function

// Set test environment variables
process.env.AWS_REGION = 'us-east-1';
process.env.DYNAMODB_TABLE_NAME = 'test-table';
process.env.S3_BUCKET_NAME = 'test-bucket';

// Mock AWS SDK globally
jest.mock('aws-sdk', () => {
    const mockS3 = {
        headObject: jest.fn().mockReturnValue({
            promise: jest.fn()
        }),
        getObject: jest.fn().mockReturnValue({
            promise: jest.fn()
        }),
        putObject: jest.fn().mockReturnValue({
            promise: jest.fn()
        })
    };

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

    return {
        S3: jest.fn(() => mockS3),
        DynamoDB: {
            DocumentClient: jest.fn(() => mockDynamoDB)
        }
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