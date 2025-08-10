# Architecture Documentation

This document provides comprehensive technical documentation for the AWS Microservices Platform architecture, including detailed diagrams, component specifications, and operational procedures.

## Table of Contents

- [System Architecture Overview](#system-architecture-overview)
- [Architecture Diagrams](#architecture-diagrams)
- [Component Specifications](#component-specifications)
- [Data Flow Patterns](#data-flow-patterns)
- [Security Architecture](#security-architecture)
- [Infrastructure Documentation](#infrastructure-documentation)
- [Operational Runbooks](#operational-runbooks)

## System Architecture Overview

The platform implements a hybrid cloud-native architecture that combines traditional compute (EC2) with serverless components (Lambda) to demonstrate modern microservices patterns while maintaining cost efficiency within AWS Free Tier constraints.

### Architecture Principles

- **Event-Driven Design**: S3 events trigger Lambda functions for asynchronous processing
- **Microservices Pattern**: Loosely coupled services with single responsibilities
- **Infrastructure as Code**: All resources defined and managed through Terraform
- **Observability First**: Comprehensive logging, monitoring, and alerting
- **Security by Design**: Least-privilege access and defense in depth
- **Cost Optimization**: Free Tier compliance with automated cost monitoring

### Core Components

1. **API Layer**
   - Application Load Balancer (ALB) for EC2 traffic distribution
   - API Gateway for serverless endpoint management
   - Route 53 for DNS management (optional)

2. **Compute Layer**
   - EC2 t2.micro instance running Node.js/Express REST API
   - Lambda functions for file processing and notifications
   - Auto Scaling Groups for high availability (optional)

3. **Storage Layer**
   - S3 buckets for file storage with event notifications
   - DynamoDB tables for metadata and application state
   - EBS volumes for EC2 persistent storage

4. **Networking**
   - VPC with public and private subnets across multiple AZs
   - Internet Gateway for public internet access
   - NAT Gateway for private subnet internet access
   - Security Groups for fine-grained access control

5. **Monitoring & Observability**
   - CloudWatch for logs, metrics, and alarms
   - Custom dashboards for operational visibility
   - SNS for alert notifications

## Architecture Diagrams

### High-Level System Architecture

```mermaid
graph TB
    subgraph "Internet"
        Client[Client Applications]
        Browser[Web Browser]
    end
    
    subgraph "AWS Cloud"
        subgraph "Edge Services"
            CF[CloudFront CDN<br/>Optional]
            R53[Route 53 DNS<br/>Optional]
        end
        
        subgraph "API Layer"
            ALB[Application Load Balancer]
            APIGW[API Gateway]
        end
        
        subgraph "Compute Layer"
            subgraph "EC2 Auto Scaling Group"
                EC2[EC2 Instance<br/>t2.micro<br/>REST API Server]
            end
            
            subgraph "Lambda Functions"
                LF1[File Processor<br/>Lambda]
                LF2[Notification Service<br/>Lambda]
            end
        end
        
        subgraph "Storage Layer"
            S3[S3 Bucket<br/>File Storage]
            DDB[DynamoDB<br/>Metadata Store]
        end
        
        subgraph "Monitoring"
            CW[CloudWatch<br/>Logs & Metrics]
            SNS[SNS Topics<br/>Notifications]
        end
        
        subgraph "Networking - VPC"
            subgraph "Public Subnet"
                ALB
                EC2
                IGW[Internet Gateway]
            end
            
            subgraph "Private Subnet"
                LF1
                LF2
                NAT[NAT Gateway]
            end
        end
    end
    
    Client --> CF
    Browser --> R53
    CF --> ALB
    R53 --> ALB
    Client --> APIGW
    
    ALB --> EC2
    APIGW --> LF1
    APIGW --> LF2
    
    EC2 --> S3
    EC2 --> DDB
    LF1 --> S3
    LF1 --> DDB
    LF2 --> SNS
    
    S3 -.->|Event Trigger| LF1
    DDB -.->|Stream| LF2
    
    EC2 --> CW
    LF1 --> CW
    LF2 --> CW
    
    IGW --> EC2
    NAT --> LF1
    NAT --> LF2
```

### Network Architecture Diagram

```mermaid
graph TB
    subgraph "AWS Region (us-east-1)"
        subgraph "VPC (10.0.0.0/16)"
            subgraph "Availability Zone A"
                subgraph "Public Subnet A (10.0.1.0/24)"
                    EC2A[EC2 Instance]
                    ALBA[ALB Target]
                end
                
                subgraph "Private Subnet A (10.0.3.0/24)"
                    LAMBDA1[Lambda Functions]
                    NATA[NAT Gateway A]
                end
            end
            
            subgraph "Availability Zone B"
                subgraph "Public Subnet B (10.0.2.0/24)"
                    EC2B[EC2 Instance<br/>Optional]
                    ALBB[ALB Target]
                end
                
                subgraph "Private Subnet B (10.0.4.0/24)"
                    LAMBDA2[Lambda Functions]
                    NATB[NAT Gateway B<br/>Optional]
                end
            end
            
            IGW[Internet Gateway]
            ALB[Application Load Balancer]
        end
    end
    
    Internet --> IGW
    IGW --> ALB
    ALB --> EC2A
    ALB --> EC2B
    
    NATA --> IGW
    NATB --> IGW
    LAMBDA1 --> NATA
    LAMBDA2 --> NATB
```

### Data Flow Architecture

```mermaid
sequenceDiagram
    participant Client
    participant ALB as Load Balancer
    participant EC2 as REST API
    participant S3 as S3 Bucket
    participant Lambda as File Processor
    participant DDB as DynamoDB
    participant SNS as Notifications
    
    Note over Client,SNS: File Upload and Processing Flow
    
    Client->>ALB: POST /api/files (multipart)
    ALB->>EC2: Forward request
    EC2->>S3: Upload file
    S3-->>EC2: Return S3 key
    EC2->>DDB: Store metadata
    EC2->>Client: Return file ID
    
    S3->>Lambda: Trigger on PUT event
    Lambda->>S3: Download file
    Lambda->>Lambda: Process file (resize/extract)
    Lambda->>S3: Upload processed file
    Lambda->>DDB: Update processing status
    Lambda->>SNS: Send completion notification
    
    Note over Client,SNS: Metadata Retrieval Flow
    
    Client->>ALB: GET /api/metadata/:id
    ALB->>EC2: Forward request
    EC2->>DDB: Query metadata
    DDB-->>EC2: Return data
    EC2->>Client: Return metadata
```

### Security Architecture Diagram

```mermaid
graph TB
    subgraph "Security Layers"
        subgraph "Network Security"
            SG1[EC2 Security Group<br/>HTTP/HTTPS: 80,443<br/>SSH: 22]
            SG2[Lambda Security Group<br/>HTTPS: 443]
            SG3[RDS Security Group<br/>MySQL: 3306]
            NACL[Network ACLs<br/>Subnet-level filtering]
        end
        
        subgraph "Identity & Access"
            IAM1[EC2 Instance Role<br/>S3 + DynamoDB access]
            IAM2[Lambda Execution Role<br/>CloudWatch + S3 access]
            IAM3[API Gateway Role<br/>Lambda invoke permissions]
        end
        
        subgraph "Data Security"
            S3POL[S3 Bucket Policy<br/>Authenticated access only]
            DDBPOL[DynamoDB Resource Policy<br/>Application access only]
            KMS[KMS Keys<br/>Encryption at rest]
        end
        
        subgraph "Application Security"
            WAF[AWS WAF<br/>SQL injection protection]
            CORS[CORS Policy<br/>Cross-origin restrictions]
            RATE[Rate Limiting<br/>API Gateway throttling]
        end
    end
```

## Component Specifications

### EC2 REST API Server

**Instance Configuration:**
- **Instance Type**: t2.micro (1 vCPU, 1 GB RAM)
- **Operating System**: Amazon Linux 2
- **Storage**: 8 GB GP2 EBS volume
- **Network**: Public subnet with Elastic IP
- **Security Group**: HTTP (80), HTTPS (443), SSH (22)

**Application Stack:**
- **Runtime**: Node.js 18.x
- **Framework**: Express.js 4.x
- **Process Manager**: PM2
- **Monitoring**: CloudWatch Agent

**API Endpoints:**
```
GET  /health              - Health check
GET  /api/files           - List files
POST /api/files           - Upload file
GET  /api/metadata/:id    - Get metadata
POST /api/process/:id     - Trigger processing
```

### Lambda Functions

**File Processor Function:**
- **Runtime**: Node.js 18.x
- **Memory**: 128 MB
- **Timeout**: 30 seconds
- **Trigger**: S3 PUT events
- **Environment Variables**:
  - `BUCKET_NAME`: S3 bucket name
  - `DYNAMODB_TABLE`: Metadata table name
  - `LOG_LEVEL`: Logging level

**Notification Service Function:**
- **Runtime**: Node.js 18.x
- **Memory**: 128 MB
- **Timeout**: 15 seconds
- **Trigger**: DynamoDB streams, SNS topics
- **Environment Variables**:
  - `SNS_TOPIC_ARN`: Notification topic
  - `EMAIL_FROM`: Sender email address

### Storage Components

**S3 Bucket Configuration:**
```json
{
  "versioning": "Enabled",
  "publicReadAccess": false,
  "eventNotifications": [
    {
      "event": "s3:ObjectCreated:*",
      "destination": "lambda:file-processor"
    }
  ],
  "lifecycleRules": [
    {
      "status": "Enabled",
      "transitions": [
        {
          "days": 30,
          "storageClass": "STANDARD_IA"
        }
      ]
    }
  ]
}
```

**DynamoDB Table Schema:**
```json
{
  "tableName": "file_metadata",
  "partitionKey": "file_id",
  "sortKey": "version",
  "attributes": [
    {"name": "file_id", "type": "S"},
    {"name": "version", "type": "N"},
    {"name": "filename", "type": "S"},
    {"name": "upload_timestamp", "type": "N"},
    {"name": "processing_status", "type": "S"}
  ],
  "billingMode": "PAY_PER_REQUEST"
}
```

## Data Flow Patterns

### 1. Synchronous File Upload Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant ALB as Load Balancer
    participant EC2 as REST API
    participant S3 as S3 Bucket
    participant DDB as DynamoDB
    
    C->>ALB: POST /api/files
    ALB->>EC2: Route request
    EC2->>EC2: Validate file
    EC2->>S3: Generate presigned URL
    S3-->>EC2: Return URL
    EC2->>DDB: Create metadata record
    EC2->>C: Return upload URL & file ID
    C->>S3: Upload file directly
    S3-->>C: Confirm upload
```

### 2. Asynchronous Processing Flow

```mermaid
sequenceDiagram
    participant S3 as S3 Bucket
    participant Lambda as File Processor
    participant DDB as DynamoDB
    participant SNS as Notification Service
    
    S3->>Lambda: S3 PUT event
    Lambda->>S3: Download original file
    Lambda->>Lambda: Process file (resize/extract)
    Lambda->>S3: Upload processed file
    Lambda->>DDB: Update processing status
    Lambda->>SNS: Publish completion event
    SNS->>Lambda: Trigger notification
    Lambda->>Lambda: Send email/webhook
```

### 3. Metadata Query Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant APIGW as API Gateway
    participant Lambda as Query Function
    participant DDB as DynamoDB
    
    C->>APIGW: GET /metadata/:id
    APIGW->>Lambda: Invoke function
    Lambda->>DDB: Query metadata
    DDB-->>Lambda: Return data
    Lambda->>Lambda: Transform response
    Lambda-->>APIGW: Return formatted data
    APIGW-->>C: JSON response
```

## Security Architecture

### Network Security

**VPC Security Groups:**
```hcl
# EC2 Security Group
resource "aws_security_group" "ec2_sg" {
  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  
  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }
  
  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["10.0.0.0/16"]  # VPC only
  }
}
```

### IAM Security

**Least Privilege Policies:**
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:GetObject",
        "s3:PutObject"
      ],
      "Resource": "arn:aws:s3:::microservices-bucket/*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:UpdateItem"
      ],
      "Resource": "arn:aws:dynamodb:*:*:table/file_metadata"
    }
  ]
}
```

### Data Security

**Encryption Configuration:**
- **S3**: AES-256 server-side encryption
- **DynamoDB**: Encryption at rest with AWS managed keys
- **EBS**: Encrypted volumes with AWS managed keys
- **CloudWatch**: Log encryption with KMS

## Infrastructure Documentation

### Terraform Module Structure

```
terraform/modules/
├── vpc/                    # VPC and networking
│   ├── main.tf            # VPC, subnets, gateways
│   ├── variables.tf       # Input variables
│   └── outputs.tf         # Network resource outputs
├── compute/               # EC2 instances
│   ├── main.tf            # Instance, security groups
│   ├── user_data.sh       # Bootstrap script
│   └── variables.tf       # Compute variables
├── serverless/            # Lambda functions
│   ├── main.tf            # Lambda, API Gateway
│   ├── lambda_functions/  # Function source code
│   └── outputs.tf         # Function ARNs
├── storage/               # S3 and DynamoDB
│   ├── main.tf            # Buckets and tables
│   └── outputs.tf         # Storage resource outputs
├── iam/                   # IAM roles and policies
│   ├── main.tf            # Roles, policies, attachments
│   └── outputs.tf         # Role ARNs
└── monitoring/            # CloudWatch resources
    ├── main.tf            # Log groups, alarms
    └── variables.tf       # Monitoring configuration
```

### Resource Dependencies

```mermaid
graph TD
    VPC[VPC Module] --> COMPUTE[Compute Module]
    VPC --> SERVERLESS[Serverless Module]
    IAM[IAM Module] --> COMPUTE
    IAM --> SERVERLESS
    STORAGE[Storage Module] --> SERVERLESS
    STORAGE --> COMPUTE
    MONITORING[Monitoring Module] --> COMPUTE
    MONITORING --> SERVERLESS
```

## Operational Runbooks

### Deployment Procedures

#### Initial Deployment

1. **Pre-deployment Checklist**
   ```bash
   # Verify AWS credentials
   aws sts get-caller-identity
   
   # Check Terraform version
   terraform version
   
   # Validate configuration
   cd terraform
   terraform validate
   ```

2. **Deployment Steps**
   ```bash
   # Initialize Terraform
   terraform init
   
   # Plan deployment
   terraform plan -out=tfplan
   
   # Review plan output
   # Apply changes
   terraform apply tfplan
   
   # Verify deployment
   terraform output
   ```

3. **Post-deployment Verification**
   ```bash
   # Test API endpoints
   EC2_IP=$(terraform output -raw ec2_public_ip)
   curl -f http://$EC2_IP/health
   
   # Check Lambda functions
   aws lambda list-functions --query 'Functions[].FunctionName'
   
   # Verify S3 bucket
   aws s3 ls $(terraform output -raw s3_bucket_name)
   ```

#### Rolling Updates

1. **Application Updates**
   ```bash
   # Update application code
   cd src/api
   npm run build
   
   # Deploy to EC2
   ./scripts/deploy-api.sh
   
   # Verify health
   curl http://$EC2_IP/health
   ```

2. **Lambda Function Updates**
   ```bash
   # Build Lambda package
   cd src/lambda/file-processor
   npm run build
   
   # Deploy function
   ./scripts/update-lambda.sh file-processor
   
   # Test function
   aws lambda invoke --function-name file-processor test-output.json
   ```

#### Infrastructure Updates

1. **Terraform Updates**
   ```bash
   # Plan changes
   terraform plan -out=tfplan
   
   # Review changes carefully
   # Apply updates
   terraform apply tfplan
   ```

### Monitoring and Alerting

#### Health Check Procedures

1. **System Health Monitoring**
   ```bash
   # Check EC2 instance status
   aws ec2 describe-instance-status --instance-ids $(terraform output -raw ec2_instance_id)
   
   # Check Lambda function health
   aws lambda get-function --function-name file-processor
   
   # Check S3 bucket accessibility
   aws s3api head-bucket --bucket $(terraform output -raw s3_bucket_name)
   
   # Check DynamoDB table status
   aws dynamodb describe-table --table-name file_metadata
   ```

2. **Application Health Monitoring**
   ```bash
   # API health check
   curl -f http://$EC2_IP/health
   
   # Check application logs
   aws logs tail /aws/ec2/microservices-api --follow
   
   # Check Lambda logs
   aws logs tail /aws/lambda/file-processor --follow
   ```

#### Incident Response

1. **Service Degradation Response**
   ```bash
   # Check CloudWatch alarms
   aws cloudwatch describe-alarms --state-value ALARM
   
   # Review recent deployments
   terraform show
   
   # Check error rates
   aws logs filter-log-events --log-group-name /aws/ec2/microservices-api --filter-pattern "ERROR"
   ```

2. **Recovery Procedures**
   ```bash
   # Restart EC2 application
   ssh -i ~/.ssh/key.pem ec2-user@$EC2_IP
   sudo systemctl restart microservices-api
   
   # Redeploy Lambda function
   ./scripts/update-lambda.sh file-processor
   
   # Clear S3 event backlog
   aws s3api list-objects-v2 --bucket $(terraform output -raw s3_bucket_name) --query 'Contents[?LastModified>`2024-01-01`]'
   ```

### Backup and Recovery

#### Data Backup Procedures

1. **DynamoDB Backup**
   ```bash
   # Create on-demand backup
   aws dynamodb create-backup --table-name file_metadata --backup-name "backup-$(date +%Y%m%d)"
   
   # List existing backups
   aws dynamodb list-backups --table-name file_metadata
   ```

2. **S3 Data Protection**
   ```bash
   # Verify versioning is enabled
   aws s3api get-bucket-versioning --bucket $(terraform output -raw s3_bucket_name)
   
   # List object versions
   aws s3api list-object-versions --bucket $(terraform output -raw s3_bucket_name)
   ```

#### Disaster Recovery

1. **Infrastructure Recovery**
   ```bash
   # Restore from Terraform state
   terraform import aws_instance.main i-1234567890abcdef0
   
   # Rebuild infrastructure
   terraform apply -auto-approve
   ```

2. **Data Recovery**
   ```bash
   # Restore DynamoDB from backup
   aws dynamodb restore-table-from-backup --target-table-name file_metadata_restored --backup-arn <backup-arn>
   
   # Restore S3 object version
   aws s3api restore-object --bucket <bucket> --key <key> --version-id <version>
   ```

### Performance Optimization

#### Monitoring Performance Metrics

1. **API Performance**
   ```bash
   # Check response times
   aws cloudwatch get-metric-statistics --namespace AWS/ApplicationELB --metric-name TargetResponseTime --start-time 2024-01-01T00:00:00Z --end-time 2024-01-01T23:59:59Z --period 3600 --statistics Average
   
   # Monitor error rates
   aws cloudwatch get-metric-statistics --namespace AWS/ApplicationELB --metric-name HTTPCode_Target_4XX_Count --start-time 2024-01-01T00:00:00Z --end-time 2024-01-01T23:59:59Z --period 3600 --statistics Sum
   ```

2. **Lambda Performance**
   ```bash
   # Check execution duration
   aws cloudwatch get-metric-statistics --namespace AWS/Lambda --metric-name Duration --dimensions Name=FunctionName,Value=file-processor --start-time 2024-01-01T00:00:00Z --end-time 2024-01-01T23:59:59Z --period 3600 --statistics Average
   
   # Monitor cold starts
   aws cloudwatch get-metric-statistics --namespace AWS/Lambda --metric-name ConcurrentExecutions --dimensions Name=FunctionName,Value=file-processor --start-time 2024-01-01T00:00:00Z --end-time 2024-01-01T23:59:59Z --period 300 --statistics Maximum
   ```

#### Optimization Procedures

1. **Lambda Optimization**
   ```bash
   # Increase memory allocation
   aws lambda update-function-configuration --function-name file-processor --memory-size 256
   
   # Enable provisioned concurrency
   aws lambda put-provisioned-concurrency-config --function-name file-processor --qualifier $LATEST --provisioned-concurrency-units 2
   ```

2. **DynamoDB Optimization**
   ```bash
   # Monitor capacity utilization
   aws cloudwatch get-metric-statistics --namespace AWS/DynamoDB --metric-name ConsumedReadCapacityUnits --dimensions Name=TableName,Value=file_metadata --start-time 2024-01-01T00:00:00Z --end-time 2024-01-01T23:59:59Z --period 3600 --statistics Sum
   
   # Adjust capacity if needed (pay-per-request mode recommended for Free Tier)
   aws dynamodb update-table --table-name file_metadata --billing-mode PAY_PER_REQUEST
   ```