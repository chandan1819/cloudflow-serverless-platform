# Monitoring Module - Variables

variable "project_name" {
  description = "Name of the project"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "log_retention_days" {
  description = "Number of days to retain CloudWatch logs"
  type        = number
  default     = 7  # Keep costs low within Free Tier
}

variable "enable_alarms" {
  description = "Enable CloudWatch alarms"
  type        = bool
  default     = true
}

variable "enable_dashboard" {
  description = "Enable CloudWatch dashboard"
  type        = bool
  default     = true
}

variable "ec2_instance_id" {
  description = "EC2 instance ID for monitoring"
  type        = string
  default     = ""
}

variable "lambda_function_name" {
  description = "Lambda function name for monitoring"
  type        = string
  default     = ""
}

variable "dynamodb_table_name" {
  description = "DynamoDB table name for monitoring"
  type        = string
  default     = ""
}

variable "sns_topic_arn" {
  description = "SNS topic ARN for alarm notifications"
  type        = string
  default     = ""
}

variable "ec2_cpu_threshold" {
  description = "CPU utilization threshold for EC2 alarm"
  type        = number
  default     = 80
}

variable "lambda_error_threshold" {
  description = "Error count threshold for Lambda alarm"
  type        = number
  default     = 5
}

variable "enable_alerts" {
  description = "Enable SNS alerts and notifications"
  type        = bool
  default     = true
}

variable "alert_email" {
  description = "Email address for alert notifications"
  type        = string
  default     = ""
}

variable "alert_processor_lambda_arn" {
  description = "ARN of the Lambda function that processes alerts"
  type        = string
  default     = ""
}

variable "free_tier_request_threshold" {
  description = "Daily API request threshold for Free Tier monitoring"
  type        = number
  default     = 30000  # 900k/month = ~30k/day
}

variable "free_tier_lambda_threshold" {
  description = "Daily Lambda invocation threshold for Free Tier monitoring"
  type        = number
  default     = 33333  # 1M/month = ~33k/day
}

variable "dynamodb_capacity_threshold" {
  description = "DynamoDB capacity threshold for alerts"
  type        = number
  default     = 20  # Conservative threshold for Free Tier
}