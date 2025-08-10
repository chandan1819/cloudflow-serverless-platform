# AWS Microservices Platform - Main Terraform Configuration
# This file defines the core infrastructure components and module calls

terraform {
  required_version = ">= 1.0"
  
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  # Backend configuration for remote state storage
  # Uncomment and configure when ready to use remote state
  # backend "s3" {
  #   bucket = "your-terraform-state-bucket"
  #   key    = "aws-microservices-platform/terraform.tfstate"
  #   region = "us-east-1"
  # }
}

# Configure the AWS Provider
provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = var.project_name
      Environment = var.environment
      ManagedBy   = "Terraform"
    }
  }
}

# VPC and Networking Module
module "vpc" {
  source = "./modules/vpc"

  project_name = var.project_name
  environment  = var.environment
  vpc_cidr     = var.vpc_cidr
}

# IAM Roles and Policies Module
module "iam" {
  source = "./modules/iam"

  project_name = var.project_name
  environment  = var.environment
}

# S3 Storage Module
module "storage" {
  source = "./modules/storage"

  project_name = var.project_name
  environment  = var.environment
}

# DynamoDB Module
module "database" {
  source = "./modules/database"

  project_name = var.project_name
  environment  = var.environment
}

# EC2 Compute Module
module "compute" {
  source = "./modules/compute"

  project_name        = var.project_name
  environment         = var.environment
  vpc_id              = module.vpc.vpc_id
  public_subnet_id    = module.vpc.public_subnet_id
  instance_profile_name = module.iam.ec2_instance_profile_name
  security_group_id   = module.vpc.ec2_security_group_id
}

# Lambda Serverless Module
module "serverless" {
  source = "./modules/serverless"

  project_name                     = var.project_name
  environment                      = var.environment
  lambda_execution_role_arn        = module.iam.lambda_execution_role_arn
  lambda_file_processor_role_arn   = module.iam.lambda_file_processor_role_arn
  lambda_notification_role_arn     = module.iam.lambda_notification_role_arn
  lambda_alert_processor_role_arn  = module.iam.lambda_alert_processor_role_arn
  s3_bucket_name                   = module.storage.s3_bucket_name
  s3_bucket_arn                    = module.storage.s3_bucket_arn
  dynamodb_table_name              = module.database.dynamodb_table_name
  dynamodb_table_arn               = module.database.dynamodb_table_arn
  enable_alert_processor           = var.enable_alerts
  alert_email_recipients           = var.alert_email
  alert_from_email                 = var.alert_from_email
  slack_webhook_url                = var.slack_webhook_url
}

# API Gateway Module
module "api_gateway" {
  source = "./modules/api_gateway"

  project_name                = var.project_name
  environment                 = var.environment
  file_processor_function_arn = module.serverless.file_processor_function_arn
  notification_function_arn   = module.serverless.notification_function_arn
  ec2_instance_ip            = module.compute.ec2_public_ip
}

# CloudWatch Monitoring Module
module "monitoring" {
  source = "./modules/monitoring"

  project_name                  = var.project_name
  environment                   = var.environment
  ec2_instance_id              = module.compute.ec2_instance_id
  lambda_function_name         = module.serverless.file_processor_function_name
  dynamodb_table_name          = module.database.dynamodb_table_name
  enable_alerts                = var.enable_alerts
  alert_email                  = var.alert_email
  alert_processor_lambda_arn   = module.serverless.alert_processor_function_arn
}