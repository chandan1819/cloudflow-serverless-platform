# Serverless Module - Main Configuration
# This module creates Lambda functions and related resources

# Data source for current AWS region
data "aws_region" "current" {}

# Data source for current AWS caller identity
data "aws_caller_identity" "current" {}

# Create ZIP files for Lambda functions (only when not using S3 deployment)
data "archive_file" "file_processor_zip" {
  count       = var.use_s3_deployment ? 0 : 1
  type        = "zip"
  source_dir  = "${path.module}/lambda_functions/file_processor"
  output_path = "${path.module}/lambda_functions/file_processor.zip"
}

data "archive_file" "notification_service_zip" {
  count       = var.use_s3_deployment ? 0 : 1
  type        = "zip"
  source_dir  = "${path.module}/lambda_functions/notification_service"
  output_path = "${path.module}/lambda_functions/notification_service.zip"
}

# File Processor Lambda Function
resource "aws_lambda_function" "file_processor" {
  # Use S3 deployment if enabled, otherwise use local file
  s3_bucket         = var.use_s3_deployment ? var.lambda_deployment_bucket : null
  s3_key            = var.use_s3_deployment ? var.file_processor_package_key : null
  filename          = var.use_s3_deployment ? null : data.archive_file.file_processor_zip[0].output_path
  source_code_hash  = var.use_s3_deployment ? null : data.archive_file.file_processor_zip[0].output_base64sha256
  
  function_name    = "${var.project_name}-${var.environment}-file-processor"
  role            = var.lambda_file_processor_role_arn
  handler         = "index.lambda_handler"
  runtime         = "python3.9"
  timeout         = 30
  memory_size     = 128
  
  # Add shared layer if provided
  layers = var.lambda_layer_arn != "" ? [var.lambda_layer_arn] : []
  
  environment {
    variables = {
      DYNAMODB_TABLE_NAME = var.dynamodb_table_name
      S3_BUCKET_NAME      = var.s3_bucket_name
      AWS_REGION          = data.aws_region.current.name
      ENVIRONMENT         = var.environment
      PROJECT_NAME        = var.project_name
    }
  }
  
  tags = {
    Name        = "${var.project_name}-${var.environment}-file-processor"
    Environment = var.environment
    Project     = var.project_name
    Type        = "file-processor"
  }
  
  depends_on = var.use_s3_deployment ? [] : [
    data.archive_file.file_processor_zip[0]
  ]
}

# Notification Service Lambda Function
resource "aws_lambda_function" "notification_service" {
  # Use S3 deployment if enabled, otherwise use local file
  s3_bucket         = var.use_s3_deployment ? var.lambda_deployment_bucket : null
  s3_key            = var.use_s3_deployment ? var.notification_service_package_key : null
  filename          = var.use_s3_deployment ? null : data.archive_file.notification_service_zip[0].output_path
  source_code_hash  = var.use_s3_deployment ? null : data.archive_file.notification_service_zip[0].output_base64sha256
  
  function_name    = "${var.project_name}-${var.environment}-notification-service"
  role            = var.lambda_notification_role_arn
  handler         = "index.lambda_handler"
  runtime         = "python3.9"
  timeout         = 15
  memory_size     = 128
  
  # Add shared layer if provided
  layers = var.lambda_layer_arn != "" ? [var.lambda_layer_arn] : []
  
  environment {
    variables = {
      DYNAMODB_TABLE_NAME = var.dynamodb_table_name
      S3_BUCKET_NAME      = var.s3_bucket_name
      AWS_REGION          = data.aws_region.current.name
      ENVIRONMENT         = var.environment
      PROJECT_NAME        = var.project_name
    }
  }
  
  tags = {
    Name        = "${var.project_name}-${var.environment}-notification-service"
    Environment = var.environment
    Project     = var.project_name
    Type        = "notification-service"
  }
  
  depends_on = var.use_s3_deployment ? [] : [
    data.archive_file.notification_service_zip[0]
  ]
}

# CloudWatch Log Groups for Lambda functions
resource "aws_cloudwatch_log_group" "file_processor_logs" {
  name              = "/aws/lambda/${aws_lambda_function.file_processor.function_name}"
  retention_in_days = 7
  
  tags = {
    Name        = "${var.project_name}-${var.environment}-file-processor-logs"
    Environment = var.environment
    Project     = var.project_name
  }
}

resource "aws_cloudwatch_log_group" "notification_service_logs" {
  name              = "/aws/lambda/${aws_lambda_function.notification_service.function_name}"
  retention_in_days = 7
  
  tags = {
    Name        = "${var.project_name}-${var.environment}-notification-service-logs"
    Environment = var.environment
    Project     = var.project_name
  }
}

# S3 bucket notification to trigger file processor Lambda
resource "aws_s3_bucket_notification" "file_processor_trigger" {
  bucket = var.s3_bucket_name
  
  lambda_function {
    lambda_function_arn = aws_lambda_function.file_processor.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "uploads/"
    filter_suffix       = ""
  }
  
  depends_on = [aws_lambda_permission.allow_s3_invoke_file_processor]
}

# Lambda permission for S3 to invoke file processor
resource "aws_lambda_permission" "allow_s3_invoke_file_processor" {
  statement_id  = "AllowExecutionFromS3Bucket"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.file_processor.function_name
  principal     = "s3.amazonaws.com"
  source_arn    = var.s3_bucket_arn
}

# Lambda permission for API Gateway to invoke file processor
resource "aws_lambda_permission" "allow_api_gateway_invoke_file_processor" {
  statement_id  = "AllowExecutionFromAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.file_processor.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "arn:aws:execute-api:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:*/*/*"
}

# Lambda permission for API Gateway to invoke notification service
resource "aws_lambda_permission" "allow_api_gateway_invoke_notification_service" {
  statement_id  = "AllowExecutionFromAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.notification_service.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "arn:aws:execute-api:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:*/*/*"
}

# DynamoDB stream trigger for notification service (if streams are enabled)
resource "aws_lambda_event_source_mapping" "dynamodb_stream_trigger" {
  count             = var.enable_dynamodb_streams ? 1 : 0
  event_source_arn  = var.dynamodb_stream_arn
  function_name     = aws_lambda_function.notification_service.arn
  starting_position = "LATEST"
  
  depends_on = [aws_lambda_function.notification_service]
}

# Alert Processor Lambda Function
resource "aws_lambda_function" "alert_processor" {
  count            = var.enable_alert_processor ? 1 : 0
  filename         = "${path.root}/../src/lambda/alert-processor.zip"
  function_name    = "${var.project_name}-${var.environment}-alert-processor"
  role            = var.lambda_alert_processor_role_arn
  handler         = "index.handler"
  runtime         = "nodejs18.x"
  timeout         = 30
  memory_size     = 128
  
  environment {
    variables = {
      AWS_REGION                = data.aws_region.current.name
      ENVIRONMENT              = var.environment
      PROJECT_NAME             = var.project_name
      ALERT_EMAIL_RECIPIENTS   = var.alert_email_recipients
      ALERT_FROM_EMAIL         = var.alert_from_email
      SLACK_WEBHOOK_URL        = var.slack_webhook_url
    }
  }
  
  tags = {
    Name        = "${var.project_name}-${var.environment}-alert-processor"
    Environment = var.environment
    Project     = var.project_name
    Type        = "alert-processor"
  }
}

# CloudWatch Log Group for Alert Processor
resource "aws_cloudwatch_log_group" "alert_processor_logs" {
  count             = var.enable_alert_processor ? 1 : 0
  name              = "/aws/lambda/${aws_lambda_function.alert_processor[0].function_name}"
  retention_in_days = 7
  
  tags = {
    Name        = "${var.project_name}-${var.environment}-alert-processor-logs"
    Environment = var.environment
    Project     = var.project_name
  }
}

# Shared Lambda Layer (optional)
resource "aws_lambda_layer_version" "shared_layer" {
  count               = var.use_s3_deployment && var.lambda_deployment_bucket != "" ? 1 : 0
  layer_name          = "${var.project_name}-${var.environment}-shared-layer"
  s3_bucket           = var.lambda_deployment_bucket
  s3_key              = "lambda-packages/shared-layer.zip"
  compatible_runtimes = ["python3.9", "python3.10", "python3.11"]
  description         = "Shared dependencies for ${var.project_name} Lambda functions"
  
  lifecycle {
    create_before_destroy = true
  }
}