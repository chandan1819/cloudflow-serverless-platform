# Terraform Infrastructure Documentation

This document provides comprehensive documentation for the Terraform infrastructure code used in the AWS Microservices Platform.

## Table of Contents

- [Module Overview](#module-overview)
- [Module Documentation](#module-documentation)
- [Resource Dependencies](#resource-dependencies)
- [Variable Reference](#variable-reference)
- [Output Reference](#output-reference)
- [Best Practices](#best-practices)
- [Troubleshooting](#troubleshooting)

## Module Overview

The infrastructure is organized into modular Terraform configurations that follow best practices for reusability, maintainability, and security.

### Module Structure

```
terraform/
├── main.tf                 # Root module configuration
├── variables.tf            # Root module variables
├── outputs.tf              # Root module outputs
├── terraform.tfvars.example # Example variable values
└── modules/
    ├── vpc/                # VPC and networking resources
    ├── compute/            # EC2 instances and related resources
    ├── serverless/         # Lambda functions and API Gateway
    ├── storage/            # S3 buckets and DynamoDB tables
    ├── iam/                # IAM roles, policies, and attachments
    ├── api_gateway/        # API Gateway configuration
    └── monitoring/         # CloudWatch logs, metrics, and alarms
```

## Module Documentation

### VPC Module (`modules/vpc/`)

**Purpose**: Creates VPC, subnets, gateways, and networking infrastructure.

**Resources Created**:
- VPC with DNS support
- Public and private subnets across multiple AZs
- Internet Gateway for public internet access
- NAT Gateway for private subnet internet access
- Route tables and associations
- Security groups for different service tiers

**Variables**:
```hcl
variable "vpc_cidr" {
  description = "CIDR block for VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "availability_zones" {
  description = "List of availability zones"
  type        = list(string)
  default     = ["us-east-1a", "us-east-1b"]
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets"
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24"]
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private subnets"
  type        = list(string)
  default     = ["10.0.3.0/24", "10.0.4.0/24"]
}
```

**Outputs**:
```hcl
output "vpc_id" {
  description = "ID of the VPC"
  value       = aws_vpc.main.id
}

output "public_subnet_ids" {
  description = "IDs of the public subnets"
  value       = aws_subnet.public[*].id
}

output "private_subnet_ids" {
  description = "IDs of the private subnets"
  value       = aws_subnet.private[*].id
}

output "security_group_ids" {
  description = "Map of security group IDs"
  value = {
    ec2    = aws_security_group.ec2.id
    lambda = aws_security_group.lambda.id
    rds    = aws_security_group.rds.id
  }
}
```

### Compute Module (`modules/compute/`)

**Purpose**: Creates EC2 instances, launch configurations, and related compute resources.

**Resources Created**:
- EC2 instance with t2.micro instance type
- Elastic IP for static public IP
- Security group for HTTP/HTTPS/SSH access
- User data script for application deployment
- CloudWatch agent configuration

**Key Configuration**:
```hcl
resource "aws_instance" "main" {
  ami                    = data.aws_ami.amazon_linux.id
  instance_type          = var.instance_type
  key_name              = var.key_pair_name
  vpc_security_group_ids = [var.security_group_id]
  subnet_id             = var.public_subnet_id
  iam_instance_profile  = var.instance_profile_name

  user_data = base64encode(templatefile("${path.module}/user_data.sh", {
    s3_bucket_name    = var.s3_bucket_name
    dynamodb_table    = var.dynamodb_table_name
    aws_region        = var.aws_region
  }))

  root_block_device {
    volume_type           = "gp2"
    volume_size           = 8
    delete_on_termination = true
    encrypted             = true
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-ec2"
    Environment = var.environment
    Project     = var.project_name
  }
}
```

### Serverless Module (`modules/serverless/`)

**Purpose**: Creates Lambda functions, API Gateway, and serverless infrastructure.

**Resources Created**:
- Lambda functions for file processing and notifications
- API Gateway REST API with methods and integrations
- Lambda permissions for API Gateway and S3 triggers
- CloudWatch log groups for Lambda functions

**Lambda Function Configuration**:
```hcl
resource "aws_lambda_function" "file_processor" {
  filename         = data.archive_file.file_processor.output_path
  function_name    = "${var.project_name}-${var.environment}-file-processor"
  role            = var.lambda_execution_role_arn
  handler         = "index.handler"
  source_code_hash = data.archive_file.file_processor.output_base64sha256
  runtime         = "nodejs18.x"
  timeout         = 30
  memory_size     = 128

  environment {
    variables = {
      S3_BUCKET_NAME    = var.s3_bucket_name
      DYNAMODB_TABLE    = var.dynamodb_table_name
      LOG_LEVEL         = var.log_level
    }
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-file-processor"
    Environment = var.environment
    Project     = var.project_name
  }
}
```

### Storage Module (`modules/storage/`)

**Purpose**: Creates S3 buckets, DynamoDB tables, and storage-related resources.

**S3 Bucket Configuration**:
```hcl
resource "aws_s3_bucket" "main" {
  bucket = "${var.project_name}-${var.environment}-${random_string.bucket_suffix.result}"

  tags = {
    Name        = "${var.project_name}-${var.environment}-bucket"
    Environment = var.environment
    Project     = var.project_name
  }
}

resource "aws_s3_bucket_versioning" "main" {
  bucket = aws_s3_bucket.main.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "main" {
  bucket = aws_s3_bucket.main.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "main" {
  bucket = aws_s3_bucket.main.id

  rule {
    id     = "transition_to_ia"
    status = "Enabled"

    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }

    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }
}
```

**DynamoDB Table Configuration**:
```hcl
resource "aws_dynamodb_table" "file_metadata" {
  name           = "${var.project_name}-${var.environment}-file-metadata"
  billing_mode   = "PAY_PER_REQUEST"
  hash_key       = "file_id"
  range_key      = "version"

  attribute {
    name = "file_id"
    type = "S"
  }

  attribute {
    name = "version"
    type = "N"
  }

  attribute {
    name = "upload_timestamp"
    type = "N"
  }

  global_secondary_index {
    name     = "timestamp-index"
    hash_key = "upload_timestamp"
  }

  server_side_encryption {
    enabled = true
  }

  point_in_time_recovery {
    enabled = true
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-file-metadata"
    Environment = var.environment
    Project     = var.project_name
  }
}
```

### IAM Module (`modules/iam/`)

**Purpose**: Creates IAM roles, policies, and attachments following least-privilege principles.

**EC2 Instance Role**:
```hcl
resource "aws_iam_role" "ec2_role" {
  name = "${var.project_name}-${var.environment}-ec2-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "ec2.amazonaws.com"
        }
      }
    ]
  })

  tags = {
    Name        = "${var.project_name}-${var.environment}-ec2-role"
    Environment = var.environment
    Project     = var.project_name
  }
}

resource "aws_iam_policy" "ec2_policy" {
  name        = "${var.project_name}-${var.environment}-ec2-policy"
  description = "Policy for EC2 instance to access S3 and DynamoDB"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject",
          "s3:ListBucket"
        ]
        Resource = [
          var.s3_bucket_arn,
          "${var.s3_bucket_arn}/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:DeleteItem",
          "dynamodb:Query",
          "dynamodb:Scan"
        ]
        Resource = var.dynamodb_table_arn
      },
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "arn:aws:logs:*:*:*"
      }
    ]
  })
}
```

**Lambda Execution Role**:
```hcl
resource "aws_iam_role" "lambda_role" {
  name = "${var.project_name}-${var.environment}-lambda-role"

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

  tags = {
    Name        = "${var.project_name}-${var.environment}-lambda-role"
    Environment = var.environment
    Project     = var.project_name
  }
}

resource "aws_iam_role_policy_attachment" "lambda_basic_execution" {
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
  role       = aws_iam_role.lambda_role.name
}

resource "aws_iam_role_policy_attachment" "lambda_vpc_execution" {
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole"
  role       = aws_iam_role.lambda_role.name
}
```

### Monitoring Module (`modules/monitoring/`)

**Purpose**: Creates CloudWatch resources for logging, monitoring, and alerting.

**CloudWatch Log Groups**:
```hcl
resource "aws_cloudwatch_log_group" "ec2_logs" {
  name              = "/aws/ec2/${var.project_name}-${var.environment}"
  retention_in_days = 7

  tags = {
    Name        = "${var.project_name}-${var.environment}-ec2-logs"
    Environment = var.environment
    Project     = var.project_name
  }
}

resource "aws_cloudwatch_log_group" "lambda_logs" {
  for_each = var.lambda_function_names

  name              = "/aws/lambda/${each.value}"
  retention_in_days = 7

  tags = {
    Name        = "${each.value}-logs"
    Environment = var.environment
    Project     = var.project_name
  }
}
```

**CloudWatch Alarms**:
```hcl
resource "aws_cloudwatch_metric_alarm" "high_cpu" {
  alarm_name          = "${var.project_name}-${var.environment}-high-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "CPUUtilization"
  namespace           = "AWS/EC2"
  period              = "300"
  statistic           = "Average"
  threshold           = "80"
  alarm_description   = "This metric monitors ec2 cpu utilization"
  alarm_actions       = [var.sns_topic_arn]

  dimensions = {
    InstanceId = var.ec2_instance_id
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-high-cpu-alarm"
    Environment = var.environment
    Project     = var.project_name
  }
}

resource "aws_cloudwatch_metric_alarm" "lambda_errors" {
  for_each = var.lambda_function_names

  alarm_name          = "${each.value}-errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = "2"
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = "300"
  statistic           = "Sum"
  threshold           = "5"
  alarm_description   = "This metric monitors lambda errors"
  alarm_actions       = [var.sns_topic_arn]

  dimensions = {
    FunctionName = each.value
  }

  tags = {
    Name        = "${each.value}-error-alarm"
    Environment = var.environment
    Project     = var.project_name
  }
}
```

## Resource Dependencies

### Dependency Graph

```mermaid
graph TD
    VPC[VPC Module] --> COMPUTE[Compute Module]
    VPC --> SERVERLESS[Serverless Module]
    VPC --> STORAGE[Storage Module]
    
    IAM[IAM Module] --> COMPUTE
    IAM --> SERVERLESS
    
    STORAGE --> COMPUTE
    STORAGE --> SERVERLESS
    
    COMPUTE --> MONITORING[Monitoring Module]
    SERVERLESS --> MONITORING
    
    APIGW[API Gateway Module] --> SERVERLESS
    
    subgraph "Core Infrastructure"
        VPC
        IAM
    end
    
    subgraph "Application Layer"
        COMPUTE
        SERVERLESS
        STORAGE
    end
    
    subgraph "Management Layer"
        MONITORING
        APIGW
    end
```

### Module Dependencies

1. **VPC Module** (No dependencies)
   - Must be created first as it provides networking foundation

2. **IAM Module** (No dependencies)
   - Can be created in parallel with VPC
   - Provides roles and policies for other modules

3. **Storage Module** (Depends on: VPC, IAM)
   - Requires VPC for security group references
   - Requires IAM for bucket policies

4. **Compute Module** (Depends on: VPC, IAM, Storage)
   - Requires VPC for subnet and security group placement
   - Requires IAM for instance profile
   - Requires Storage for S3 bucket and DynamoDB table references

5. **Serverless Module** (Depends on: VPC, IAM, Storage)
   - Requires VPC for Lambda VPC configuration
   - Requires IAM for execution roles
   - Requires Storage for S3 triggers and DynamoDB access

6. **Monitoring Module** (Depends on: Compute, Serverless)
   - Requires resource IDs from other modules for alarm configuration

## Variable Reference

### Root Module Variables

```hcl
variable "aws_region" {
  description = "AWS region for resources"
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Name of the project"
  type        = string
  default     = "aws-microservices"
}

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
  default     = "dev"
}

variable "instance_type" {
  description = "EC2 instance type"
  type        = string
  default     = "t2.micro"
}

variable "key_pair_name" {
  description = "Name of the AWS key pair for EC2 access"
  type        = string
  default     = ""
}

variable "enable_monitoring" {
  description = "Enable CloudWatch monitoring and alarms"
  type        = bool
  default     = true
}

variable "log_retention_days" {
  description = "CloudWatch log retention period in days"
  type        = number
  default     = 7
}

variable "enable_nat_gateway" {
  description = "Enable NAT Gateway for private subnets"
  type        = bool
  default     = true
}

variable "lambda_memory_size" {
  description = "Memory size for Lambda functions in MB"
  type        = number
  default     = 128
}

variable "lambda_timeout" {
  description = "Timeout for Lambda functions in seconds"
  type        = number
  default     = 30
}
```

### Environment-Specific Variables

Create separate `.tfvars` files for different environments:

**dev.tfvars**:
```hcl
environment = "dev"
instance_type = "t2.micro"
enable_monitoring = true
log_retention_days = 7
lambda_memory_size = 128
```

**staging.tfvars**:
```hcl
environment = "staging"
instance_type = "t2.small"
enable_monitoring = true
log_retention_days = 14
lambda_memory_size = 256
```

**prod.tfvars**:
```hcl
environment = "prod"
instance_type = "t3.small"
enable_monitoring = true
log_retention_days = 30
lambda_memory_size = 512
```

## Output Reference

### Root Module Outputs

```hcl
output "vpc_id" {
  description = "ID of the VPC"
  value       = module.vpc.vpc_id
}

output "ec2_public_ip" {
  description = "Public IP address of the EC2 instance"
  value       = module.compute.public_ip
}

output "ec2_instance_id" {
  description = "ID of the EC2 instance"
  value       = module.compute.instance_id
}

output "s3_bucket_name" {
  description = "Name of the S3 bucket"
  value       = module.storage.s3_bucket_name
}

output "s3_bucket_arn" {
  description = "ARN of the S3 bucket"
  value       = module.storage.s3_bucket_arn
}

output "dynamodb_table_name" {
  description = "Name of the DynamoDB table"
  value       = module.storage.dynamodb_table_name
}

output "api_gateway_url" {
  description = "URL of the API Gateway"
  value       = module.serverless.api_gateway_url
}

output "lambda_function_names" {
  description = "Names of the Lambda functions"
  value       = module.serverless.lambda_function_names
}

output "cloudwatch_log_groups" {
  description = "CloudWatch log group names"
  value       = module.monitoring.log_group_names
}
```

## Best Practices

### 1. State Management

**Remote State Configuration**:
```hcl
terraform {
  backend "s3" {
    bucket         = "your-terraform-state-bucket"
    key            = "aws-microservices/terraform.tfstate"
    region         = "us-east-1"
    encrypt        = true
    dynamodb_table = "terraform-state-lock"
  }
}
```

### 2. Resource Naming

**Consistent Naming Convention**:
```hcl
locals {
  name_prefix = "${var.project_name}-${var.environment}"
  
  common_tags = {
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "terraform"
    CreatedAt   = timestamp()
  }
}

resource "aws_instance" "main" {
  # ... other configuration
  
  tags = merge(local.common_tags, {
    Name = "${local.name_prefix}-ec2"
    Type = "compute"
  })
}
```

### 3. Security Best Practices

**Least Privilege IAM Policies**:
```hcl
data "aws_iam_policy_document" "lambda_policy" {
  statement {
    effect = "Allow"
    actions = [
      "s3:GetObject",
      "s3:PutObject"
    ]
    resources = [
      "${aws_s3_bucket.main.arn}/*"
    ]
    
    condition {
      test     = "StringEquals"
      variable = "s3:prefix"
      values   = ["uploads/", "processed/"]
    }
  }
}
```

### 4. Cost Optimization

**Free Tier Resource Selection**:
```hcl
# Use data sources to select Free Tier eligible resources
data "aws_ec2_instance_type" "free_tier" {
  instance_type = "t2.micro"
}

resource "aws_instance" "main" {
  instance_type = data.aws_ec2_instance_type.free_tier.instance_type
  
  # Ensure instance is stopped outside business hours
  lifecycle {
    ignore_changes = [
      ami,  # Prevent unnecessary replacements
    ]
  }
}
```

### 5. Environment Separation

**Workspace Usage**:
```bash
# Create workspaces for different environments
terraform workspace new dev
terraform workspace new staging
terraform workspace new prod

# Use workspace in configuration
locals {
  environment = terraform.workspace
  
  instance_counts = {
    dev     = 1
    staging = 1
    prod    = 2
  }
}

resource "aws_instance" "main" {
  count = local.instance_counts[local.environment]
  # ... other configuration
}
```

## Troubleshooting

### Common Issues

#### 1. State Lock Issues

**Problem**: Terraform state is locked
```bash
Error: Error locking state: Error acquiring the state lock
```

**Solution**:
```bash
# Force unlock (use with caution)
terraform force-unlock <lock-id>

# Or check DynamoDB table for stuck locks
aws dynamodb scan --table-name terraform-state-lock
```

#### 2. Resource Already Exists

**Problem**: Resource already exists in AWS
```bash
Error: ResourceAlreadyExistsException
```

**Solution**:
```bash
# Import existing resource
terraform import aws_s3_bucket.main existing-bucket-name

# Or use different resource names
```

#### 3. IAM Permission Issues

**Problem**: Insufficient permissions
```bash
Error: UnauthorizedOperation
```

**Solution**:
```bash
# Check current user permissions
aws sts get-caller-identity
aws iam get-user
aws iam list-attached-user-policies --user-name <username>

# Attach required policies
aws iam attach-user-policy --user-name <username> --policy-arn <policy-arn>
```

#### 4. Free Tier Limit Exceeded

**Problem**: Resources exceed Free Tier limits
```bash
Error: LimitExceededException
```

**Solution**:
```bash
# Check current usage
aws support describe-trusted-advisor-checks
aws ce get-usage-and-costs

# Modify configuration to stay within limits
```

### Debugging Commands

```bash
# Enable detailed logging
export TF_LOG=DEBUG
export TF_LOG_PATH=terraform.log

# Validate configuration
terraform validate

# Check formatting
terraform fmt -check -diff

# Plan with detailed output
terraform plan -detailed-exitcode

# Show current state
terraform show

# List resources in state
terraform state list

# Show specific resource
terraform state show aws_instance.main

# Refresh state
terraform refresh

# Check provider versions
terraform version
terraform providers
```

### Performance Optimization

```bash
# Parallel execution
terraform apply -parallelism=10

# Target specific resources
terraform apply -target=module.vpc

# Use partial configuration
terraform init -backend-config="bucket=my-bucket"

# Enable provider plugin cache
export TF_PLUGIN_CACHE_DIR="$HOME/.terraform.d/plugin-cache"
```