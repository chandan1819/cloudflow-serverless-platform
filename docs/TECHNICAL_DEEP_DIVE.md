# Technical Deep Dive - AWS Microservices Platform

## Implementation Details for Technical Interviews

### 1. System Architecture Decisions

#### Why Microservices?
```javascript
// Service separation example
// File Service - handles file operations
class FileService {
    async uploadFile(file, metadata) {
        // S3 upload logic
        // DynamoDB metadata storage
        // Event publishing
    }
}

// Processing Service - handles file processing
class ProcessingService {
    async processFile(fileId, options) {
        // Lambda invocation
        // Status tracking
        // Result handling
    }
}
```

**Benefits Explained:**
- **Single Responsibility**: Each service has one clear purpose
- **Independent Scaling**: Services scale based on demand
- **Technology Flexibility**: Different services can use different tech stacks
- **Fault Isolation**: Failure in one service doesn't crash the system

#### Event-Driven Architecture
```mermaid
graph LR
    A[File Upload] --> B[S3 Event]
    B --> C[Lambda Trigger]
    C --> D[Processing]
    D --> E[SNS Notification]
    E --> F[Status Update]
```

### 2. AWS Service Integration Patterns

#### S3 Integration Pattern
```javascript
// Robust S3 upload with error handling
class S3Service {
    async uploadFile(file, key) {
        const params = {
            Bucket: this.bucketName,
            Key: key,
            Body: file.buffer,
            ContentType: file.mimetype,
            ServerSideEncryption: 'AES256',
            Metadata: {
                'upload-timestamp': Date.now().toString(),
                'original-name': file.originalname
            }
        };

        try {
            const result = await this.s3.upload(params).promise();
            await this.logUpload(key, result);
            return result;
        } catch (error) {
            await this.handleUploadError(error, key);
            throw error;
        }
    }
}
```

#### DynamoDB Access Patterns
```javascript
// Optimized DynamoDB queries
class DynamoService {
    // Single item access
    async getFileMetadata(fileId) {
        const params = {
            TableName: this.tableName,
            Key: { fileId },
            ConsistentRead: true
        };
        return await this.dynamodb.get(params).promise();
    }

    // Paginated list with filters
    async listFiles(filters, pagination) {
        const params = {
            TableName: this.tableName,
            FilterExpression: this.buildFilterExpression(filters),
            ExpressionAttributeValues: this.buildAttributeValues(filters),
            Limit: pagination.limit,
            ExclusiveStartKey: pagination.lastKey
        };
        return await this.dynamodb.scan(params).promise();
    }
}
```

#### Lambda Invocation Patterns
```javascript
// Synchronous vs Asynchronous Lambda calls
class LambdaService {
    // Synchronous - wait for result
    async processFileSync(fileId, options) {
        const params = {
            FunctionName: 'file-processor',
            InvocationType: 'RequestResponse',
            Payload: JSON.stringify({ fileId, options })
        };
        
        const result = await this.lambda.invoke(params).promise();
        return JSON.parse(result.Payload);
    }

    // Asynchronous - fire and forget
    async processFileAsync(fileId, options) {
        const params = {
            FunctionName: 'file-processor',
            InvocationType: 'Event',
            Payload: JSON.stringify({ fileId, options })
        };
        
        return await this.lambda.invoke(params).promise();
    }
}
```

### 3. Error Handling & Resilience Patterns

#### Circuit Breaker Pattern
```javascript
class CircuitBreaker {
    constructor(threshold = 5, timeout = 60000) {
        this.failureThreshold = threshold;
        this.timeout = timeout;
        this.failureCount = 0;
        this.state = 'CLOSED'; // CLOSED, OPEN, HALF_OPEN
        this.nextAttempt = Date.now();
    }

    async execute(operation) {
        if (this.state === 'OPEN') {
            if (Date.now() < this.nextAttempt) {
                throw new Error('Circuit breaker is OPEN');
            }
            this.state = 'HALF_OPEN';
        }

        try {
            const result = await operation();
            this.onSuccess();
            return result;
        } catch (error) {
            this.onFailure();
            throw error;
        }
    }

    onSuccess() {
        this.failureCount = 0;
        this.state = 'CLOSED';
    }

    onFailure() {
        this.failureCount++;
        if (this.failureCount >= this.failureThreshold) {
            this.state = 'OPEN';
            this.nextAttempt = Date.now() + this.timeout;
        }
    }
}
```

#### Retry with Exponential Backoff
```javascript
class RetryService {
    async executeWithRetry(operation, maxRetries = 3) {
        let lastError;
        
        for (let attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                return await operation();
            } catch (error) {
                lastError = error;
                
                if (attempt === maxRetries) break;
                
                const delay = Math.min(1000 * Math.pow(2, attempt - 1), 30000);
                await this.sleep(delay);
            }
        }
        
        throw lastError;
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}
```

### 4. Monitoring & Observability Implementation

#### Custom Metrics Service
```javascript
class MetricsService {
    constructor() {
        this.cloudwatch = new AWS.CloudWatch();
        this.namespace = 'AWS/MicroservicesPlatform';
    }

    async putMetric(metricName, value, unit = 'Count', dimensions = []) {
        const params = {
            Namespace: this.namespace,
            MetricData: [{
                MetricName: metricName,
                Value: value,
                Unit: unit,
                Dimensions: dimensions.map(dim => ({
                    Name: dim.name,
                    Value: dim.value
                })),
                Timestamp: new Date()
            }]
        };

        try {
            await this.cloudwatch.putMetricData(params).promise();
        } catch (error) {
            console.error('Failed to put metric:', error);
            // Don't throw - metrics shouldn't break the main flow
        }
    }

    // Middleware for automatic API metrics
    requestMetricsMiddleware() {
        return (req, res, next) => {
            const startTime = Date.now();
            
            res.on('finish', () => {
                const duration = Date.now() - startTime;
                const statusCode = res.statusCode;
                
                this.putMetric('RequestCount', 1, 'Count', [
                    { name: 'Method', value: req.method },
                    { name: 'Route', value: req.route?.path || 'unknown' },
                    { name: 'StatusCode', value: statusCode.toString() }
                ]);
                
                this.putMetric('RequestDuration', duration, 'Milliseconds', [
                    { name: 'Method', value: req.method },
                    { name: 'Route', value: req.route?.path || 'unknown' }
                ]);
            });
            
            next();
        };
    }
}
```

#### Structured Logging
```javascript
class LoggingService {
    constructor() {
        this.winston = require('winston');
        this.logger = this.winston.createLogger({
            level: process.env.LOG_LEVEL || 'info',
            format: this.winston.format.combine(
                this.winston.format.timestamp(),
                this.winston.format.errors({ stack: true }),
                this.winston.format.json()
            ),
            transports: [
                new this.winston.transports.Console(),
                new this.winston.transports.CloudWatchLogs({
                    logGroupName: '/aws/ec2/microservices-api',
                    logStreamName: `${process.env.NODE_ENV}-${Date.now()}`
                })
            ]
        });
    }

    info(message, metadata = {}) {
        this.logger.info(message, {
            ...metadata,
            requestId: this.getRequestId(),
            timestamp: new Date().toISOString()
        });
    }

    error(message, error, metadata = {}) {
        this.logger.error(message, {
            ...metadata,
            error: {
                message: error.message,
                stack: error.stack,
                name: error.name
            },
            requestId: this.getRequestId(),
            timestamp: new Date().toISOString()
        });
    }
}
```

### 5. Security Implementation

#### Input Validation & Sanitization
```javascript
const Joi = require('joi');
const DOMPurify = require('isomorphic-dompurify');

class ValidationService {
    // File upload validation schema
    fileUploadSchema = Joi.object({
        file: Joi.object({
            mimetype: Joi.string().valid(
                'image/jpeg', 'image/png', 'image/gif',
                'application/pdf', 'text/plain'
            ).required(),
            size: Joi.number().max(10 * 1024 * 1024).required() // 10MB max
        }).required(),
        description: Joi.string().max(500).optional(),
        tags: Joi.array().items(Joi.string().max(50)).max(10).optional()
    });

    validateFileUpload(data) {
        const { error, value } = this.fileUploadSchema.validate(data);
        if (error) {
            throw new ValidationError(error.details[0].message);
        }
        return value;
    }

    sanitizeInput(input) {
        if (typeof input === 'string') {
            return DOMPurify.sanitize(input);
        }
        if (Array.isArray(input)) {
            return input.map(item => this.sanitizeInput(item));
        }
        if (typeof input === 'object' && input !== null) {
            const sanitized = {};
            for (const [key, value] of Object.entries(input)) {
                sanitized[key] = this.sanitizeInput(value);
            }
            return sanitized;
        }
        return input;
    }
}
```

#### IAM Role-Based Security
```hcl
# Terraform IAM configuration
resource "aws_iam_role" "lambda_execution_role" {
  name = "lambda-execution-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "lambda.amazonaws.com"
        }
      }
    ]
  })
}

resource "aws_iam_policy" "lambda_policy" {
  name = "lambda-policy"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject"
        ]
        Resource = "${aws_s3_bucket.file_storage.arn}/*"
      },
      {
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem"
        ]
        Resource = aws_dynamodb_table.file_metadata.arn
      }
    ]
  })
}
```

### 6. Performance Optimization Techniques

#### Connection Pooling
```javascript
class DatabaseConnection {
    constructor() {
        this.dynamodb = new AWS.DynamoDB.DocumentClient({
            maxRetries: 3,
            retryDelayOptions: {
                customBackoff: function(retryCount) {
                    return Math.pow(2, retryCount) * 100;
                }
            },
            httpOptions: {
                connectTimeout: 1000,
                timeout: 5000
            }
        });
    }
}
```

#### Caching Strategy
```javascript
class CacheService {
    constructor() {
        this.cache = new Map();
        this.ttl = 5 * 60 * 1000; // 5 minutes
    }

    async get(key, fetchFunction) {
        const cached = this.cache.get(key);
        
        if (cached && Date.now() - cached.timestamp < this.ttl) {
            return cached.data;
        }

        const data = await fetchFunction();
        this.cache.set(key, {
            data,
            timestamp: Date.now()
        });

        return data;
    }

    invalidate(key) {
        this.cache.delete(key);
    }
}
```

### 7. Testing Strategies

#### Unit Testing with Mocks
```javascript
describe('FileService', () => {
    let fileService;
    let mockS3;
    let mockDynamoDB;

    beforeEach(() => {
        mockS3 = {
            upload: jest.fn().mockReturnValue({
                promise: () => Promise.resolve({ Key: 'test-key' })
            })
        };
        
        mockDynamoDB = {
            put: jest.fn().mockReturnValue({
                promise: () => Promise.resolve({})
            })
        };

        fileService = new FileService(mockS3, mockDynamoDB);
    });

    test('should upload file successfully', async () => {
        const file = { buffer: Buffer.from('test'), mimetype: 'image/jpeg' };
        const result = await fileService.uploadFile(file);

        expect(mockS3.upload).toHaveBeenCalledWith(
            expect.objectContaining({
                ContentType: 'image/jpeg'
            })
        );
        expect(result).toBeDefined();
    });
});
```

#### Integration Testing
```javascript
describe('API Integration Tests', () => {
    test('complete file upload workflow', async () => {
        // Upload file
        const uploadResponse = await request(app)
            .post('/api/files')
            .attach('file', Buffer.from('test'), 'test.jpg')
            .expect(201);

        const fileId = uploadResponse.body.data.fileId;

        // Process file
        const processResponse = await request(app)
            .post(`/api/process/${fileId}`)
            .send({ processingType: 'image-resize' })
            .expect(202);

        // Check status
        const statusResponse = await request(app)
            .get(`/api/metadata/${fileId}`)
            .expect(200);

        expect(statusResponse.body.data.processingStatus).toBe('processing');
    });
});
```

### 8. Deployment & Infrastructure

#### Blue-Green Deployment Strategy
```bash
#!/bin/bash
# Blue-Green deployment script

CURRENT_ENV=$(aws elbv2 describe-target-groups --names "current" --query 'TargetGroups[0].TargetGroupArn' --output text)
NEW_ENV=$(aws elbv2 describe-target-groups --names "staging" --query 'TargetGroups[0].TargetGroupArn' --output text)

# Deploy to staging environment
terraform apply -target=module.compute_staging -auto-approve

# Health check staging
./scripts/health-check.sh staging

# Switch traffic
aws elbv2 modify-listener --listener-arn $LISTENER_ARN --default-actions Type=forward,TargetGroupArn=$NEW_ENV

# Verify production traffic
./scripts/health-check.sh production

echo "Deployment completed successfully"
```

#### Infrastructure Monitoring
```hcl
resource "aws_cloudwatch_metric_alarm" "high_cpu" {
  alarm_name          = "high-cpu-utilization"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "CPUUtilization"
  namespace           = "AWS/EC2"
  period              = "300"
  statistic           = "Average"
  threshold           = "80"
  alarm_description   = "This metric monitors ec2 cpu utilization"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    InstanceId = aws_instance.web.id
  }
}
```

### 9. Common Interview Questions & Answers

**Q: How do you handle Lambda cold starts?**
A: 
- Keep functions warm with scheduled invocations
- Optimize package size and dependencies
- Use provisioned concurrency for critical functions
- Initialize connections outside the handler

**Q: How do you ensure data consistency across services?**
A:
- Use DynamoDB transactions for ACID operations
- Implement eventual consistency patterns
- Use event sourcing for audit trails
- Implement compensating transactions for rollbacks

**Q: How do you handle service failures?**
A:
- Circuit breaker pattern to prevent cascade failures
- Retry with exponential backoff
- Dead letter queues for failed messages
- Health checks and automatic recovery

**Q: How do you optimize costs?**
A:
- Right-size resources based on metrics
- Use spot instances for non-critical workloads
- Implement S3 lifecycle policies
- Monitor and alert on cost thresholds

This technical deep dive demonstrates advanced cloud architecture patterns, best practices, and real-world problem-solving approaches that are highly valued in technical interviews.