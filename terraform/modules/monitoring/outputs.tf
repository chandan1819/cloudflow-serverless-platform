# Monitoring Module - Outputs

output "ec2_log_group_name" {
  description = "Name of the EC2 CloudWatch log group"
  value       = aws_cloudwatch_log_group.ec2_application.name
}

output "ec2_log_group_arn" {
  description = "ARN of the EC2 CloudWatch log group"
  value       = aws_cloudwatch_log_group.ec2_application.arn
}

output "lambda_file_processor_log_group_name" {
  description = "Name of the Lambda file processor CloudWatch log group"
  value       = aws_cloudwatch_log_group.lambda_file_processor.name
}

output "lambda_notification_log_group_name" {
  description = "Name of the Lambda notification service CloudWatch log group"
  value       = aws_cloudwatch_log_group.lambda_notification_service.name
}

output "api_gateway_log_group_name" {
  description = "Name of the API Gateway CloudWatch log group"
  value       = aws_cloudwatch_log_group.api_gateway.name
}

output "dashboard_url" {
  description = "URL of the CloudWatch dashboard"
  value       = var.enable_dashboard ? "https://console.aws.amazon.com/cloudwatch/home?region=${data.aws_region.current.name}#dashboards:name=${aws_cloudwatch_dashboard.main[0].dashboard_name}" : ""
}

output "sns_topic_arn" {
  description = "ARN of the SNS topic for alerts"
  value       = var.enable_alerts ? aws_sns_topic.alerts[0].arn : ""
}

output "sns_topic_name" {
  description = "Name of the SNS topic for alerts"
  value       = var.enable_alerts ? aws_sns_topic.alerts[0].name : ""
}