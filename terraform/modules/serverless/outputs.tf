# Serverless Module - Outputs

output "file_processor_function_name" {
  description = "Name of the file processor Lambda function"
  value       = aws_lambda_function.file_processor.function_name
}

output "file_processor_function_arn" {
  description = "ARN of the file processor Lambda function"
  value       = aws_lambda_function.file_processor.arn
}

output "file_processor_invoke_arn" {
  description = "Invoke ARN of the file processor Lambda function"
  value       = aws_lambda_function.file_processor.invoke_arn
}

output "notification_function_name" {
  description = "Name of the notification Lambda function"
  value       = aws_lambda_function.notification_service.function_name
}

output "notification_function_arn" {
  description = "ARN of the notification Lambda function"
  value       = aws_lambda_function.notification_service.arn
}

output "notification_invoke_arn" {
  description = "Invoke ARN of the notification Lambda function"
  value       = aws_lambda_function.notification_service.invoke_arn
}

output "file_processor_log_group_name" {
  description = "Name of the file processor CloudWatch log group"
  value       = aws_cloudwatch_log_group.file_processor_logs.name
}

output "notification_service_log_group_name" {
  description = "Name of the notification service CloudWatch log group"
  value       = aws_cloudwatch_log_group.notification_service_logs.name
}

output "alert_processor_function_arn" {
  description = "ARN of the alert processor Lambda function"
  value       = var.enable_alert_processor ? aws_lambda_function.alert_processor[0].arn : ""
}

output "alert_processor_function_name" {
  description = "Name of the alert processor Lambda function"
  value       = var.enable_alert_processor ? aws_lambda_function.alert_processor[0].function_name : ""
}

output "alert_processor_log_group_name" {
  description = "Name of the alert processor CloudWatch log group"
  value       = var.enable_alert_processor ? aws_cloudwatch_log_group.alert_processor_logs[0].name : ""
}