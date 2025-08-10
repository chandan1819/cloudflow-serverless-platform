# Storage Module - Outputs

output "s3_bucket_name" {
  description = "Name of the main S3 bucket"
  value       = aws_s3_bucket.main.id
}

output "s3_bucket_arn" {
  description = "ARN of the main S3 bucket"
  value       = aws_s3_bucket.main.arn
}

output "s3_bucket_domain_name" {
  description = "Domain name of the main S3 bucket"
  value       = aws_s3_bucket.main.bucket_domain_name
}

output "s3_bucket_regional_domain_name" {
  description = "Regional domain name of the main S3 bucket"
  value       = aws_s3_bucket.main.bucket_regional_domain_name
}

output "s3_processed_bucket_name" {
  description = "Name of the processed files S3 bucket"
  value       = aws_s3_bucket.processed.id
}

output "s3_processed_bucket_arn" {
  description = "ARN of the processed files S3 bucket"
  value       = aws_s3_bucket.processed.arn
}

output "s3_processed_bucket_domain_name" {
  description = "Domain name of the processed files S3 bucket"
  value       = aws_s3_bucket.processed.bucket_domain_name
}