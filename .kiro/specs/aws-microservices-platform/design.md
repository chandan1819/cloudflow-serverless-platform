# Design Document

## Overview

The AWS Microservices Platform is designed as a cloud-native, event-driven architecture that demonstrates modern microservices patterns while maintaining cost efficiency within AWS Free Tier limits. The platform combines traditional compute (EC2) with serverless components (Lambda) to create a hybrid architecture suitable for various workloads.

The system follows Infrastructure as Code principles using Terraform for reproducible deployments, implements security best practices with least-privilege IAM policies, and provides comprehensive monitoring and observability.

## Architecture

```mermaid
graph TB
    subgraph "Internet"
        Client[Client Applications]
        Browser[Web Browser]
    end
    
    subgraph "AWS Cloud"
        subgraph "API Layer"
            ALB[Application Load Balancer]
            APIGW[API Gateway]
        end
        
        subgraph "Compute Layer"
            EC2[EC2 Instance<br/>t2.micro<br/>REST API Server]
            Lambda1[Lambda Function<br/>File Processor]
            Lambda2[Lambda Function<br/>Notification Service]
        end
        
        subgraph "Storage Layer"
            S3[S3 Bucket<br/>Static Assets & Uploads]
            DDB[DynamoDB<br/>Metadata Store]
        end
        
        subgraph "Monitoring"
            CW[CloudWatch<br/>Logs & Metrics]
        end
        
        subgraph "Networking"
            VPC[VPC]
            PubSub[Public Subnet]
            PrivSub[Private Subnet]
            IGW[Internet Gateway]
            NAT[NAT Gateway]
        end
    end
    
    Client --> ALB
    Browser --> APIGW
    ALB --> EC2
    APIGW --> Lambda1
    APIGW --> Lambda2
    EC2 --> DDB
    EC2 --> S3
    S3 --> Lambda1
    Lambda1 --> DDB
    Lambda2 --> S3
    EC2 --> CW
    Lambda1 --> CW
    Lambda2 --> CW
    
    EC2 -.-> PubSub
    Lambda1 -.-> PrivSub
    Lambda2 -.-> PrivSub
    PubSub --> IGW
    PrivSub --> NAT
```

## Components and Interfaces

### Infrastructure Layer (Terraform)

**Core Modules:**
- `modules/vpc/` - VPC, subnets, routing, security groups
- `modules/compute/` - EC2 instances, launch configurations, user data
- `modules/serverless/` - Lambda functions, API Gateway, triggers
- `modules/storage/` - S3 buckets, DynamoDB tables
- `modules/monitoring/` - CloudWatch logs, alarms, dashboards
- `modules/iam/` - Roles, policies, instance profiles

**Module Interface Pattern:**
```hcl
# Standard module interface
variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "project_name" {
  description = "Project identifier for resource naming"
  type        = string
}

output "resource_arn" {
  description = "ARN of created resource"
  value       = aws_resource.main.arn
}
```

### Compute Components

**EC2 REST API Server:**
- **Technology Stack:** Node.js/Express or Python/Flask
- **Instance Type:** t2.micro (1 vCPU, 1GB RAM)
- **Storage:** 8GB GP2 EBS volume
- **Networking:** Public subnet with Elastic IP
- **Security:** Security group allowing HTTP/HTTPS and SSH
- **Monitoring:** CloudWatch agent for system metrics

**API Endpoints:**
```
GET  /health              - Health check endpoint
GET  /api/files           - List uploaded files
POST /api/files           - Upload file to S3
GET  /api/metadata/:id    - Retrieve file metadata
POST /api/process/:id     - Trigger file processing
```

**Lambda Functions:**

*File Processor Function:*
- **Runtime:** Python 3.9 or Node.js 18
- **Memory:** 128MB (Free Tier limit)
- **Timeout:** 30 seconds
- **Triggers:** S3 PUT events, API Gateway
- **Functionality:** Image resizing, document processing, metadata extraction

*Notification Service Function:*
- **Runtime:** Python 3.9 or Node.js 18
- **Memory:** 128MB
- **Timeout:** 15 seconds
- **Triggers:** DynamoDB streams, SNS topics
- **Functionality:** Email notifications, webhook calls, status updates

### Storage Components

**S3 Configuration:**
- **Bucket Policy:** Public read for static assets, authenticated write
- **Versioning:** Enabled with lifecycle rules
- **Event Notifications:** Trigger Lambda on object creation
- **CORS:** Configured for web application access
- **Lifecycle Rules:** 
  - Transition to IA after 30 days
  - Delete incomplete multipart uploads after 7 days

**DynamoDB Schema:**
```
Table: file_metadata
- Partition Key: file_id (String)
- Sort Key: version (Number)
- Attributes:
  - filename (String)
  - upload_timestamp (Number)
  - file_size (Number)
  - content_type (String)
  - processing_status (String)
  - s3_key (String)
  - metadata (Map)
```

### API Gateway Configuration

**REST API Structure:**
```
/api/v1/
├── /files
│   ├── GET    - List files
│   ├── POST   - Upload file
│   └── /{id}
│       ├── GET    - Get file metadata
│       └── /process
│           └── POST - Trigger processing
└── /health
    └── GET    - Service health
```

**Integration Types:**
- Lambda Proxy Integration for serverless functions
- HTTP Integration for EC2-hosted services
- Mock Integration for health checks

## Data Models

### File Metadata Model
```typescript
interface FileMetadata {
  fileId: string;
  version: number;
  filename: string;
  uploadTimestamp: number;
  fileSize: number;
  contentType: string;
  processingStatus: 'pending' | 'processing' | 'completed' | 'failed';
  s3Key: string;
  metadata: {
    dimensions?: { width: number; height: number };
    duration?: number;
    extractedText?: string;
    tags?: string[];
  };
}
```

### API Response Models
```typescript
interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  timestamp: string;
}

interface FileUploadResponse {
  fileId: string;
  uploadUrl: string;
  expiresIn: number;
}
```

## Error Handling

### Lambda Error Handling
- **Retry Logic:** Exponential backoff for transient failures
- **Dead Letter Queues:** Failed messages sent to SQS DLQ
- **Error Logging:** Structured logging to CloudWatch
- **Timeout Handling:** Graceful degradation for long-running processes

### EC2 Error Handling
- **Health Checks:** Application-level health endpoints
- **Circuit Breaker:** Prevent cascade failures to downstream services
- **Graceful Shutdown:** Handle SIGTERM signals properly
- **Error Responses:** Consistent HTTP error response format

### Infrastructure Error Handling
- **Terraform State:** Remote state with locking
- **Resource Dependencies:** Explicit dependency management
- **Rollback Strategy:** Blue-green deployment capability
- **Monitoring Alerts:** CloudWatch alarms for critical metrics

## Testing Strategy

### Unit Testing
- **Lambda Functions:** Jest/Mocha with mocked AWS SDK
- **EC2 Application:** Framework-specific testing (Jest, pytest)
- **Terraform Modules:** Terratest for infrastructure validation

### Integration Testing
- **API Testing:** Postman/Newman for endpoint validation
- **Event Flow Testing:** End-to-end file upload and processing
- **Cross-Service Testing:** Verify Lambda-S3-DynamoDB interactions

### Infrastructure Testing
- **Terraform Plan:** Validate changes before apply
- **Security Scanning:** Checkov for Terraform security analysis
- **Cost Estimation:** Infracost for Free Tier compliance validation

### Performance Testing
- **Load Testing:** Artillery.js for API endpoints
- **Lambda Cold Start:** Measure and optimize initialization time
- **Database Performance:** DynamoDB read/write capacity monitoring

### Monitoring and Observability

**CloudWatch Configuration:**
- **Custom Metrics:** Application-specific business metrics
- **Log Groups:** Separate log groups per service with retention policies
- **Dashboards:** Real-time monitoring of key performance indicators
- **Alarms:** Threshold-based alerts for error rates and latency

**Key Metrics to Monitor:**
- API response times and error rates
- Lambda execution duration and error count
- S3 request metrics and storage utilization
- DynamoDB read/write capacity consumption
- EC2 CPU, memory, and disk utilization

**Alerting Strategy:**
- **Critical Alerts:** Service unavailability, high error rates
- **Warning Alerts:** Approaching Free Tier limits, performance degradation
- **Info Alerts:** Successful deployments, batch job completions