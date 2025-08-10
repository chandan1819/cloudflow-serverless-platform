# Database Module - Variables

variable "project_name" {
  description = "Name of the project"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "read_capacity" {
  description = "Read capacity units for DynamoDB table"
  type        = number
  default     = 5  # Within Free Tier limit (25 RCU total)
}

variable "write_capacity" {
  description = "Write capacity units for DynamoDB table"
  type        = number
  default     = 5  # Within Free Tier limit (25 WCU total)
}

variable "gsi_read_capacity" {
  description = "Read capacity units for GSI"
  type        = number
  default     = 5  # Within Free Tier limit
}

variable "gsi_write_capacity" {
  description = "Write capacity units for GSI"
  type        = number
  default     = 5  # Within Free Tier limit
}

variable "enable_point_in_time_recovery" {
  description = "Enable point-in-time recovery for DynamoDB table"
  type        = bool
  default     = false  # Disabled to stay within Free Tier
}