// Jest setup file for API integration tests

// Set test environment variables
process.env.NODE_ENV = 'test';
process.env.PORT = '3001';
process.env.AWS_REGION = 'us-east-1';
process.env.S3_BUCKET_NAME = 'test-bucket';
process.env.DYNAMODB_TABLE_NAME = 'test-table';
process.env.LAMBDA_FILE_PROCESSOR_NAME = 'test-file-processor';
process.env.LAMBDA_NOTIFICATION_SERVICE_NAME = 'test-notification-service';

// Simple AWS SDK mock
const mockAWS = {
    config: { update: jest.fn() },
    S3: jest.fn(() => ({
        upload: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) }),
        headObject: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) }),
        headBucket: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) })
    })),
    DynamoDB: jest.fn(() => ({
        describeTable: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) })
    })),
    Lambda: jest.fn(() => ({
        invoke: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) }),
        listFunctions: jest.fn().mockReturnValue({ promise: () => Promise.resolve({ Functions: [] }) }),
        getFunction: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) })
    })),
    CloudWatch: jest.fn(() => ({
        putMetricData: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) }),
        putMetricAlarm: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) }),
        describeAlarms: jest.fn().mockReturnValue({ promise: () => Promise.resolve({ MetricAlarms: [] }) }),
        getMetricStatistics: jest.fn().mockReturnValue({ promise: () => Promise.resolve({ Datapoints: [] }) })
    })),
    SNS: jest.fn(() => ({
        publish: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) }),
        createTopic: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) }),
        subscribe: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) }),
        listTopics: jest.fn().mockReturnValue({ promise: () => Promise.resolve({ Topics: [] }) })
    }))
};

mockAWS.DynamoDB.DocumentClient = jest.fn(() => ({
    scan: jest.fn().mockReturnValue({ promise: () => Promise.resolve({ Items: [] }) }),
    get: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) }),
    put: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) }),
    update: jest.fn().mockReturnValue({ promise: () => Promise.resolve({}) })
}));

jest.mock('aws-sdk', () => mockAWS);

// Suppress console output during tests
console.log = jest.fn();
console.error = jest.fn();
console.warn = jest.fn();