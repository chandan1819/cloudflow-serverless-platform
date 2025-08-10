#!/bin/bash

# Comprehensive deployment script for the AWS Microservices Platform
# This script builds and deploys both API and Lambda components

set -e

# Configuration
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DIST_DIR="$PROJECT_ROOT/dist"
BUILD_TIMESTAMP=$(date +%Y%m%d-%H%M%S)

# Default values
DEPLOYMENT_BUCKET=""
ENVIRONMENT="dev"
PROJECT_NAME="aws-microservices-platform"
DEPLOY_API=true
DEPLOY_LAMBDA=true
UPLOAD_TO_S3=false

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

print_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Function to show usage
show_usage() {
    cat << EOF
Usage: $0 [OPTIONS]

Deploy the AWS Microservices Platform components

OPTIONS:
    -b, --bucket BUCKET     S3 bucket for deployment packages
    -e, --environment ENV   Environment name (default: dev)
    -p, --project PROJECT   Project name (default: aws-microservices-platform)
    --api-only             Deploy only the API component
    --lambda-only          Deploy only Lambda functions
    --upload               Upload packages to S3 after building
    -h, --help             Show this help message

EXAMPLES:
    $0 --bucket my-deployment-bucket --environment prod --upload
    $0 --lambda-only --bucket my-bucket
    $0 --api-only

EOF
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -b|--bucket)
            DEPLOYMENT_BUCKET="$2"
            UPLOAD_TO_S3=true
            shift 2
            ;;
        -e|--environment)
            ENVIRONMENT="$2"
            shift 2
            ;;
        -p|--project)
            PROJECT_NAME="$2"
            shift 2
            ;;
        --api-only)
            DEPLOY_LAMBDA=false
            shift
            ;;
        --lambda-only)
            DEPLOY_API=false
            shift
            ;;
        --upload)
            UPLOAD_TO_S3=true
            shift
            ;;
        -h|--help)
            show_usage
            exit 0
            ;;
        *)
            print_error "Unknown option: $1"
            show_usage
            exit 1
            ;;
    esac
done

# Validate inputs
if [ "$UPLOAD_TO_S3" = true ] && [ -z "$DEPLOYMENT_BUCKET" ]; then
    print_error "S3 bucket is required when --upload is specified"
    exit 1
fi

# Create dist directory
mkdir -p "$DIST_DIR"

print_status "Starting deployment build process..."
print_status "Project: $PROJECT_NAME"
print_status "Environment: $ENVIRONMENT"
print_status "Build timestamp: $BUILD_TIMESTAMP"

if [ "$UPLOAD_TO_S3" = true ]; then
    print_status "Deployment bucket: $DEPLOYMENT_BUCKET"
fi

# Build API if requested
if [ "$DEPLOY_API" = true ]; then
    print_status "Building API deployment package..."
    
    if [ -f "$PROJECT_ROOT/scripts/build-api.sh" ]; then
        cd "$PROJECT_ROOT"
        
        if [ "$UPLOAD_TO_S3" = true ]; then
            ./scripts/build-api.sh "$DEPLOYMENT_BUCKET"
        else
            ./scripts/build-api.sh
        fi
        
        print_success "API package built successfully"
    else
        print_error "API build script not found: $PROJECT_ROOT/scripts/build-api.sh"
        exit 1
    fi
fi

# Build Lambda functions if requested
if [ "$DEPLOY_LAMBDA" = true ]; then
    print_status "Building Lambda deployment packages..."
    
    if [ -f "$PROJECT_ROOT/scripts/build-lambda.sh" ]; then
        cd "$PROJECT_ROOT"
        ./scripts/build-lambda.sh
        
        # Upload Lambda packages to S3 if requested
        if [ "$UPLOAD_TO_S3" = true ]; then
            print_status "Uploading Lambda packages to S3..."
            
            LAMBDA_DIST_DIR="$DIST_DIR/lambda"
            if [ -d "$LAMBDA_DIST_DIR" ]; then
                # Upload all Lambda packages
                aws s3 sync "$LAMBDA_DIST_DIR" "s3://$DEPLOYMENT_BUCKET/lambda-packages/" \
                    --exclude "*.sh" --exclude "*.json" --exclude "*.md"
                
                print_success "Lambda packages uploaded to S3"
            else
                print_warning "Lambda dist directory not found: $LAMBDA_DIST_DIR"
            fi
        fi
        
        print_success "Lambda packages built successfully"
    else
        print_error "Lambda build script not found: $PROJECT_ROOT/scripts/build-lambda.sh"
        exit 1
    fi
fi

# Create deployment manifest
MANIFEST_FILE="$DIST_DIR/deployment-manifest.json"
cat > "$MANIFEST_FILE" << EOF
{
  "deployment": {
    "timestamp": "$BUILD_TIMESTAMP",
    "project_name": "$PROJECT_NAME",
    "environment": "$ENVIRONMENT",
    "components": {
      "api": $DEPLOY_API,
      "lambda": $DEPLOY_LAMBDA
    },
    "s3_deployment": $UPLOAD_TO_S3,
    "deployment_bucket": "$DEPLOYMENT_BUCKET"
  },
  "packages": {
EOF

# Add API package info if built
if [ "$DEPLOY_API" = true ] && [ -f "$PROJECT_ROOT/api.zip" ]; then
    API_SIZE=$(du -h "$PROJECT_ROOT/api.zip" | cut -f1)
    cat >> "$MANIFEST_FILE" << EOF
    "api": {
      "filename": "api.zip",
      "size": "$API_SIZE",
      "location": "$(pwd)/api.zip"
    },
EOF
fi

# Add Lambda package info if built
if [ "$DEPLOY_LAMBDA" = true ] && [ -d "$DIST_DIR/lambda" ]; then
    echo '    "lambda": {' >> "$MANIFEST_FILE"
    
    FIRST_LAMBDA=true
    for package in "$DIST_DIR/lambda"/*.zip; do
        if [ -f "$package" ]; then
            PACKAGE_NAME=$(basename "$package" .zip)
            PACKAGE_SIZE=$(du -h "$package" | cut -f1)
            
            if [ "$FIRST_LAMBDA" = false ]; then
                echo ',' >> "$MANIFEST_FILE"
            fi
            
            cat >> "$MANIFEST_FILE" << EOF
      "$PACKAGE_NAME": {
        "filename": "$(basename "$package")",
        "size": "$PACKAGE_SIZE",
        "location": "$package"
      }
EOF
            FIRST_LAMBDA=false
        fi
    done
    
    echo '    }' >> "$MANIFEST_FILE"
fi

# Close the manifest JSON
cat >> "$MANIFEST_FILE" << EOF
  }
}
EOF

print_success "Deployment manifest created: $MANIFEST_FILE"

# Create Terraform variables file for S3 deployment
if [ "$UPLOAD_TO_S3" = true ]; then
    TFVARS_FILE="$DIST_DIR/s3-deployment.tfvars"
    cat > "$TFVARS_FILE" << EOF
# Terraform variables for S3-based deployment
# Generated on: $BUILD_TIMESTAMP

use_s3_deployment = true
lambda_deployment_bucket = "$DEPLOYMENT_BUCKET"
application_s3_bucket = "$DEPLOYMENT_BUCKET"

# Lambda package keys
file_processor_package_key = "lambda-packages/file-processor.zip"
notification_service_package_key = "lambda-packages/notification-service.zip"

# Environment configuration
environment = "$ENVIRONMENT"
project_name = "$PROJECT_NAME"
EOF
    
    print_success "Terraform variables file created: $TFVARS_FILE"
fi

# Summary
echo ""
print_success "🎉 Deployment build completed successfully!"
echo ""
print_status "Summary:"
echo "  📦 Build timestamp: $BUILD_TIMESTAMP"
echo "  🏗️  Project: $PROJECT_NAME"
echo "  🌍 Environment: $ENVIRONMENT"

if [ "$DEPLOY_API" = true ]; then
    echo "  ✅ API package: Built"
fi

if [ "$DEPLOY_LAMBDA" = true ]; then
    echo "  ✅ Lambda packages: Built"
fi

if [ "$UPLOAD_TO_S3" = true ]; then
    echo "  ☁️  S3 deployment: Enabled"
    echo "  🪣 Deployment bucket: $DEPLOYMENT_BUCKET"
fi

echo ""
print_status "Next steps:"

if [ "$UPLOAD_TO_S3" = true ]; then
    echo "  1. Review the deployment manifest: $MANIFEST_FILE"
    echo "  2. Use the generated Terraform variables: $TFVARS_FILE"
    echo "  3. Run Terraform with S3 deployment enabled:"
    echo "     terraform apply -var-file=\"$TFVARS_FILE\""
else
    echo "  1. Review the deployment manifest: $MANIFEST_FILE"
    echo "  2. Upload packages to S3 manually if needed"
    echo "  3. Run Terraform deployment"
fi

echo ""
print_status "Package locations:"
if [ -f "$PROJECT_ROOT/api.zip" ]; then
    echo "  📄 API: $PROJECT_ROOT/api.zip"
fi

if [ -d "$DIST_DIR/lambda" ]; then
    for package in "$DIST_DIR/lambda"/*.zip; do
        if [ -f "$package" ]; then
            echo "  ⚡ Lambda: $package"
        fi
    done
fi