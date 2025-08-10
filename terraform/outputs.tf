# AWS Microservices Platform - Outputs Configuration
# This file defines all output values from the Terraform configuration

# VPC Outputs
output "vpc_id" {
  description = "ID of the VPC"
  value       = module.vpc.vpc_id
}

output "vpc_cidr_block" {
  description = "CIDR block of the VPC"
  value       = module.vpc.vpc_cidr_block
}

output "public_subnet_id" {
  description = "ID of the public subnet"
  value       = module.vpc.public_subnet_id
}

output "private_subnet_id" {
  description = "ID of the private subnet"
  value       = module.vpc.private_subnet_id
}

# EC2 Outputs
output "ec2_instance_id" {
  description = "ID of the EC2 instance"
  value       = module.compute.ec2_instance_id
}

output "ec2_public_ip" {
  description = "Public IP address of the EC2 instance"
  value       = module.compute.ec2_public_ip
}

output "ec2_public_dns" {
  description = "Public DNS name of the EC2 instance"
  value       = module.compute.ec2_public_dns
}

# S3 Outputs
output "s3_bucket_name" {
  description = "Name of the S3 bucket"
  value       = module.storage.s3_bucket_name
}

output "s3_bucket_arn" {
  description = "ARN of the S3 bucket"
  value       = module.storage.s3_bucket_arn
}

output "s3_bucket_domain_name" {
  description = "Domain name of the S3 bucket"
  value       = module.storage.s3_bucket_domain_name
}

# DynamoDB Outputs
output "dynamodb_table_name" {
  description = "Name of the DynamoDB table"
  value       = module.database.dynamodb_table_name
}

output "dynamodb_table_arn" {
  description = "ARN of the DynamoDB table"
  value       = module.database.dynamodb_table_arn
}

# Lambda Outputs
output "file_processor_function_name" {
  description = "Name of the file processor Lambda function"
  value       = module.serverless.file_processor_function_name
}

output "file_processor_function_arn" {
  description = "ARN of the file processor Lambda function"
  value       = module.serverless.file_processor_function_arn
}

output "notification_function_name" {
  description = "Name of the notification Lambda function"
  value       = module.serverless.notification_function_name
}

output "notification_function_arn" {
  description = "ARN of the notification Lambda function"
  value       = module.serverless.notification_function_arn
}

# API Gateway Outputs
output "api_gateway_url" {
  description = "URL of the API Gateway"
  value       = module.api_gateway.api_gateway_url
}

output "api_gateway_id" {
  description = "ID of the API Gateway"
  value       = module.api_gateway.api_gateway_id
}

# IAM Outputs
output "ec2_instance_profile_name" {
  description = "Name of the EC2 instance profile"
  value       = module.iam.ec2_instance_profile_name
}

output "lambda_execution_role_arn" {
  description = "ARN of the Lambda execution role"
  value       = module.iam.lambda_execution_role_arn
}

# CloudWatch Outputs
output "ec2_log_group_name" {
  description = "Name of the EC2 CloudWatch log group"
  value       = module.monitoring.ec2_log_group_name
}

output "dashboard_url" {
  description = "URL of the CloudWatch dashboard"
  value       = module.monitoring.dashboard_url
}

# Alerting Outputs
output "sns_topic_arn" {
  description = "ARN of the SNS topic for alerts"
  value       = module.monitoring.sns_topic_arn
}

output "sns_topic_name" {
  description = "Name of the SNS topic for alerts"
  value       = module.monitoring.sns_topic_name
}

output "alert_processor_function_name" {
  description = "Name of the alert processor Lambda function"
  value       = module.serverless.alert_processor_function_name
}

# Application URLs
output "application_url" {
  description = "Main application URL"
  value       = "http://${module.compute.ec2_public_ip}"
}

output "api_base_url" {
  description = "Base URL for API endpoints"
  value       = "http://${module.compute.ec2_public_ip}/api"
}

output "health_check_url" {
  description = "Health check endpoint URL"
  value       = "http://${module.compute.ec2_public_ip}/health"
}

# Deployment Information
output "deployment_info" {
  description = "Deployment information and next steps"
  value = {
    region           = var.aws_region
    environment      = var.environment
    project_name     = var.project_name
    terraform_version = "~> 1.0"
    aws_provider_version = "~> 5.0"
    deployment_timestamp = timestamp()
  }
}