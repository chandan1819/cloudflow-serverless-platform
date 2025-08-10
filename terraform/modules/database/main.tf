# Database Module - Main Configuration
# This module creates DynamoDB tables

# DynamoDB table for file metadata
resource "aws_dynamodb_table" "file_metadata" {
  name           = "${var.project_name}-${var.environment}-file-metadata"
  billing_mode   = "PROVISIONED"
  read_capacity  = var.read_capacity
  write_capacity = var.write_capacity
  hash_key       = "file_id"
  range_key      = "version"

  # Enable streams for event processing
  stream_enabled   = true
  stream_view_type = "NEW_AND_OLD_IMAGES"

  attribute {
    name = "file_id"
    type = "S"
  }

  attribute {
    name = "version"
    type = "N"
  }

  # Global Secondary Index for querying by processing status
  global_secondary_index {
    name            = "ProcessingStatusIndex"
    hash_key        = "processing_status"
    range_key       = "upload_timestamp"
    read_capacity   = var.gsi_read_capacity
    write_capacity  = var.gsi_write_capacity
    projection_type = "ALL"
  }

  attribute {
    name = "processing_status"
    type = "S"
  }

  attribute {
    name = "upload_timestamp"
    type = "N"
  }

  # Enable point-in-time recovery
  point_in_time_recovery {
    enabled = var.enable_point_in_time_recovery
  }

  # Server-side encryption
  server_side_encryption {
    enabled = true
  }

  tags = {
    Name        = "${var.project_name}-${var.environment}-file-metadata"
    Environment = var.environment
    Project     = var.project_name
    ManagedBy   = "terraform"
  }
}