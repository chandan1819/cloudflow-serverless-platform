# Serverless Module - Variables

variable "project_name" {
  description = "Name of the project"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "lambda_execution_role_arn" {
  description = "ARN of the Lambda execution role"
  type        = string
}

variable "s3_bucket_name" {
  description = "Name of the S3 bucket"
  type        = string
}

variable "s3_bucket_arn" {
  description = "ARN of the S3 bucket"
  type        = string
}

variable "dynamodb_table_name" {
  description = "Name of the DynamoDB table"
  type        = string
}

variable "dynamodb_table_arn" {
  description = "ARN of the DynamoDB table"
  type        = string
}

variable "lambda_file_processor_role_arn" {
  description = "ARN of the Lambda file processor role"
  type        = string
}

variable "lambda_notification_role_arn" {
  description = "ARN of the Lambda notification role"
  type        = string
}

variable "enable_dynamodb_streams" {
  description = "Whether to enable DynamoDB streams for notifications"
  type        = bool
  default     = false
}

variable "dynamodb_stream_arn" {
  description = "ARN of the DynamoDB stream"
  type        = string
  default     = ""
}

variable "lambda_deployment_bucket" {
  description = "S3 bucket for Lambda deployment packages"
  type        = string
  default     = ""
}

variable "use_s3_deployment" {
  description = "Whether to deploy Lambda functions from S3 packages"
  type        = bool
  default     = false
}

variable "file_processor_package_key" {
  description = "S3 key for file processor Lambda package"
  type        = string
  default     = "lambda-packages/file-processor.zip"
}

variable "notification_service_package_key" {
  description = "S3 key for notification service Lambda package"
  type        = string
  default     = "lambda-packages/notification-service.zip"
}

variable "lambda_layer_arn" {
  description = "ARN of shared Lambda layer"
  type        = string
  default     = ""
}

variable "enable_alert_processor" {
  description = "Enable alert processor Lambda function"
  type        = bool
  default     = true
}

variable "lambda_alert_processor_role_arn" {
  description = "IAM role ARN for alert processor Lambda function"
  type        = string
  default     = ""
}

variable "alert_email_recipients" {
  description = "Comma-separated list of email addresses for alerts"
  type        = string
  default     = ""
}

variable "alert_from_email" {
  description = "From email address for SES alerts"
  type        = string
  default     = ""
}

variable "slack_webhook_url" {
  description = "Slack webhook URL for notifications"
  type        = string
  default     = ""
}