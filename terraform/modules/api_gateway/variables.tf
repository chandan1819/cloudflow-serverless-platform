# API Gateway Module - Variables

variable "project_name" {
  description = "Name of the project"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "file_processor_function_arn" {
  description = "ARN of the file processor Lambda function"
  type        = string
}

variable "file_processor_function_name" {
  description = "Name of the file processor Lambda function"
  type        = string
}

variable "notification_function_arn" {
  description = "ARN of the notification Lambda function"
  type        = string
  default     = ""
}

variable "ec2_instance_ip" {
  description = "Public IP of the EC2 instance"
  type        = string
}

variable "stage_name" {
  description = "API Gateway stage name"
  type        = string
  default     = "prod"
}

variable "cloudwatch_log_group_arn" {
  description = "CloudWatch log group ARN for API Gateway access logs"
  type        = string
}