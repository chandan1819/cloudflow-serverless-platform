#!/bin/bash

# Script to update Lambda function code after initial deployment
# Usage: ./update-lambda.sh <function-name> [environment] [s3-bucket]

set -e

FUNCTION_NAME="$1"
ENVIRONMENT="${2:-dev}"
S3_BUCKET="$3"
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

show_usage() {
    cat << EOF
Usage: $0 <function-name> [environment] [s3-bucket]

Update Lambda function code

ARGUMENTS:
    function-name       Name of the Lambda function (file-processor, notification-service)
    environment         Environment name (default: dev)
    s3-bucket          S3 bucket for deployment (optional, uses direct upload if not provided)

EXAMPLES:
    $0 file-processor dev my-deployment-bucket
    $0 notification-service prod
    $0 file-processor

Available functions:
    - file-processor
    - notification-service

EOF
}

if [ -z "$FUNCTION_NAME" ]; then
    print_error "Function name is required"
    show_usage
    exit 1
fi

# Validate function name
case "$FUNCTION_NAME" in
    file-processor|notification-service)
        ;;
    *)
        print_error "Invalid function name: $FUNCTION_NAME"
        print_error "Valid options: file-processor, notification-service"
        exit 1
        ;;
esac

# Determine AWS Lambda function name
AWS_FUNCTION_NAME="aws-microservices-platform-${ENVIRONMENT}-${FUNCTION_NAME}"

print_status "Updating Lambda function: $AWS_FUNCTION_NAME"

# Build the function package
print_status "Building function package..."
cd "$PROJECT_ROOT"

if [ ! -f "scripts/package-lambda-function.sh" ]; then
    print_error "Package script not found: scripts/package-lambda-function.sh"
    exit 1
fi

# Create temporary directory for this update
TEMP_DIST_DIR=$(mktemp -d)
./scripts/package-lambda-function.sh "$FUNCTION_NAME" "$TEMP_DIST_DIR"

PACKAGE_FILE="$TEMP_DIST_DIR/${FUNCTION_NAME}.zip"

if [ ! -f "$PACKAGE_FILE" ]; then
    print_error "Package file not created: $PACKAGE_FILE"
    exit 1
fi

# Check package size
PACKAGE_SIZE_BYTES=$(stat -f%z "$PACKAGE_FILE" 2>/dev/null || stat -c%s "$PACKAGE_FILE" 2>/dev/null)
PACKAGE_SIZE_MB=$((PACKAGE_SIZE_BYTES / 1024 / 1024))

print_status "Package size: ${PACKAGE_SIZE_MB}MB"

# Update function code
if [ -n "$S3_BUCKET" ] && [ "$PACKAGE_SIZE_BYTES" -gt 52428800 ]; then
    # Use S3 for large packages (>50MB)
    print_status "Package is large (${PACKAGE_SIZE_MB}MB), uploading to S3..."
    
    S3_KEY="lambda-updates/${FUNCTION_NAME}-$(date +%Y%m%d-%H%M%S).zip"
    aws s3 cp "$PACKAGE_FILE" "s3://$S3_BUCKET/$S3_KEY"
    
    print_status "Updating function code from S3..."
    aws lambda update-function-code \
        --function-name "$AWS_FUNCTION_NAME" \
        --s3-bucket "$S3_BUCKET" \
        --s3-key "$S3_KEY"
        
elif [ "$PACKAGE_SIZE_BYTES" -le 52428800 ]; then
    # Direct upload for smaller packages
    print_status "Updating function code directly..."
    aws lambda update-function-code \
        --function-name "$AWS_FUNCTION_NAME" \
        --zip-file "fileb://$PACKAGE_FILE"
else
    print_error "Package is too large (${PACKAGE_SIZE_MB}MB) and no S3 bucket provided"
    print_error "Please provide an S3 bucket for packages larger than 50MB"
    rm -rf "$TEMP_DIST_DIR"
    exit 1
fi

# Wait for update to complete
print_status "Waiting for function update to complete..."
aws lambda wait function-updated --function-name "$AWS_FUNCTION_NAME"

# Get updated function info
FUNCTION_INFO=$(aws lambda get-function --function-name "$AWS_FUNCTION_NAME" --query 'Configuration.[LastModified,CodeSize,Version]' --output text)
LAST_MODIFIED=$(echo "$FUNCTION_INFO" | cut -f1)
CODE_SIZE=$(echo "$FUNCTION_INFO" | cut -f2)
VERSION=$(echo "$FUNCTION_INFO" | cut -f3)

print_success "Function updated successfully!"
print_status "Last modified: $LAST_MODIFIED"
print_status "Code size: $CODE_SIZE bytes"
print_status "Version: $VERSION"

# Test the function
print_status "Testing function..."
TEST_PAYLOAD='{"test": true, "timestamp": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'"}'

aws lambda invoke \
    --function-name "$AWS_FUNCTION_NAME" \
    --payload "$TEST_PAYLOAD" \
    --cli-binary-format raw-in-base64-out \
    /tmp/lambda-test-response.json > /dev/null

if [ $? -eq 0 ]; then
    print_success "Function test completed successfully"
    print_status "Response:"
    cat /tmp/lambda-test-response.json | jq . 2>/dev/null || cat /tmp/lambda-test-response.json
    rm -f /tmp/lambda-test-response.json
else
    print_error "Function test failed"
fi

# Clean up
rm -rf "$TEMP_DIST_DIR"

print_success "Lambda function update completed: $AWS_FUNCTION_NAME"