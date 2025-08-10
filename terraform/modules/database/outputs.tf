# Database Module - Outputs

output "dynamodb_table_name" {
  description = "Name of the DynamoDB table"
  value       = aws_dynamodb_table.file_metadata.name
}

output "dynamodb_table_arn" {
  description = "ARN of the DynamoDB table"
  value       = aws_dynamodb_table.file_metadata.arn
}

output "dynamodb_table_id" {
  description = "ID of the DynamoDB table"
  value       = aws_dynamodb_table.file_metadata.id
}

output "dynamodb_stream_arn" {
  description = "ARN of the DynamoDB stream"
  value       = aws_dynamodb_table.file_metadata.stream_arn
}

output "dynamodb_stream_label" {
  description = "Label of the DynamoDB stream"
  value       = aws_dynamodb_table.file_metadata.stream_label
}