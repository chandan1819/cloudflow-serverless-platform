# Storage Module - Variables

variable "project_name" {
  description = "Name of the project"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "lambda_file_processor_arn" {
  description = "ARN of the Lambda file processor function"
  type        = string
  default     = ""
}

variable "enable_versioning" {
  description = "Enable versioning on S3 bucket"
  type        = bool
  default     = true
}

variable "enable_cors" {
  description = "Enable CORS configuration on S3 bucket"
  type        = bool
  default     = true
}