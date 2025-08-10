# IAM Module - Outputs

output "ec2_instance_profile_name" {
  description = "Name of the EC2 instance profile"
  value       = aws_iam_instance_profile.ec2_profile.name
}

output "ec2_role_arn" {
  description = "ARN of the EC2 IAM role"
  value       = aws_iam_role.ec2_role.arn
}

output "lambda_execution_role_arn" {
  description = "ARN of the Lambda execution role"
  value       = aws_iam_role.lambda_execution_role.arn
}

output "lambda_file_processor_role_arn" {
  description = "ARN of the Lambda file processor role"
  value       = aws_iam_role.lambda_file_processor_role.arn
}

output "lambda_notification_role_arn" {
  description = "ARN of the Lambda notification role"
  value       = aws_iam_role.lambda_notification_role.arn
}

output "ec2_policy_arn" {
  description = "ARN of the EC2 policy"
  value       = aws_iam_policy.ec2_policy.arn
}

output "lambda_logging_policy_arn" {
  description = "ARN of the Lambda logging policy"
  value       = aws_iam_policy.lambda_logging_policy.arn
}

output "lambda_s3_dynamodb_policy_arn" {
  description = "ARN of the Lambda S3 and DynamoDB policy"
  value       = aws_iam_policy.lambda_s3_dynamodb_policy.arn
}

output "lambda_alert_processor_role_arn" {
  description = "ARN of the Lambda alert processor role"
  value       = aws_iam_role.lambda_alert_processor_role.arn
}