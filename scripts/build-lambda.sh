#!/bin/bash

# Build script for packaging Lambda functions for deployment
# This script creates deployment packages for all Lambda functions

set -e

# Configuration
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LAMBDA_SOURCE_DIR="$PROJECT_ROOT/terraform/modules/serverless/lambda_functions"
BUILD_DIR="$PROJECT_ROOT/build/lambda"
DIST_DIR="$PROJECT_ROOT/dist/lambda"

echo "Building Lambda deployment packages..."
echo "Project root: $PROJECT_ROOT"
echo "Lambda source: $LAMBDA_SOURCE_DIR"
echo "Build directory: $BUILD_DIR"
echo "Distribution directory: $DIST_DIR"

# Clean and create directories
rm -rf "$BUILD_DIR" "$DIST_DIR"
mkdir -p "$BUILD_DIR" "$DIST_DIR"

# Function to build a Lambda function
build_lambda_function() {
    local function_name="$1"
    local function_dir="$LAMBDA_SOURCE_DIR/$function_name"
    local build_function_dir="$BUILD_DIR/$function_name"
    
    echo "Building Lambda function: $function_name"
    
    if [ ! -d "$function_dir" ]; then
        echo "❌ Function directory not found: $function_dir"
        return 1
    fi
    
    # Create build directory for this function
    mkdir -p "$build_function_dir"
    
    # Copy function code
    cp "$function_dir"/*.py "$build_function_dir/"
    
    # Check if requirements.txt exists
    if [ -f "$function_dir/requirements.txt" ]; then
        echo "Installing dependencies for $function_name..."
        
        # Install dependencies to the build directory
        pip install -r "$function_dir/requirements.txt" -t "$build_function_dir" --quiet
        
        # Remove unnecessary files to reduce package size
        find "$build_function_dir" -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true
        find "$build_function_dir" -type d -name "*.dist-info" -exec rm -rf {} + 2>/dev/null || true
        find "$build_function_dir" -type d -name "*.egg-info" -exec rm -rf {} + 2>/dev/null || true
        find "$build_function_dir" -name "*.pyc" -delete 2>/dev/null || true
        find "$build_function_dir" -name "*.pyo" -delete 2>/dev/null || true
        
        # Remove test files and documentation
        find "$build_function_dir" -type d -name "tests" -exec rm -rf {} + 2>/dev/null || true
        find "$build_function_dir" -type d -name "test" -exec rm -rf {} + 2>/dev/null || true
        find "$build_function_dir" -name "*.md" -delete 2>/dev/null || true
        find "$build_function_dir" -name "*.txt" ! -name "requirements.txt" -delete 2>/dev/null || true
    else
        echo "No requirements.txt found for $function_name, skipping dependency installation"
    fi
    
    # Create deployment package
    echo "Creating deployment package for $function_name..."
    cd "$build_function_dir"
    zip -r "$DIST_DIR/${function_name}.zip" . -q
    
    # Calculate package size
    local package_size=$(du -h "$DIST_DIR/${function_name}.zip" | cut -f1)
    echo "✅ Package created: ${function_name}.zip (${package_size})"
    
    cd "$PROJECT_ROOT"
}

# Build all Lambda functions
echo "Discovering Lambda functions..."
for function_dir in "$LAMBDA_SOURCE_DIR"/*; do
    if [ -d "$function_dir" ]; then
        function_name=$(basename "$function_dir")
        build_lambda_function "$function_name"
    fi
done

# Create a shared layer if there are common dependencies
echo "Creating shared Lambda layer..."
LAYER_BUILD_DIR="$BUILD_DIR/shared-layer/python"
mkdir -p "$LAYER_BUILD_DIR"

# Common dependencies that could be shared
cat > "$BUILD_DIR/shared-requirements.txt" << 'EOF'
boto3==1.34.0
botocore==1.34.0
EOF

# Install shared dependencies
pip install -r "$BUILD_DIR/shared-requirements.txt" -t "$LAYER_BUILD_DIR" --quiet

# Clean up shared layer
find "$LAYER_BUILD_DIR" -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true
find "$LAYER_BUILD_DIR" -type d -name "*.dist-info" -exec rm -rf {} + 2>/dev/null || true
find "$LAYER_BUILD_DIR" -type d -name "*.egg-info" -exec rm -rf {} + 2>/dev/null || true
find "$LAYER_BUILD_DIR" -name "*.pyc" -delete 2>/dev/null || true
find "$LAYER_BUILD_DIR" -name "*.pyo" -delete 2>/dev/null || true

# Create layer package
cd "$BUILD_DIR/shared-layer"
zip -r "$DIST_DIR/shared-layer.zip" . -q
cd "$PROJECT_ROOT"

layer_size=$(du -h "$DIST_DIR/shared-layer.zip" | cut -f1)
echo "✅ Shared layer created: shared-layer.zip (${layer_size})"

# Create environment-specific configuration files
echo "Creating environment configuration templates..."

# File processor environment template
cat > "$DIST_DIR/file-processor-env.json" << 'EOF'
{
  "Variables": {
    "DYNAMODB_TABLE_NAME": "${dynamo_table_name}",
    "S3_BUCKET_NAME": "${s3_bucket_name}",
    "AWS_REGION": "${aws_region}",
    "LOG_LEVEL": "INFO"
  }
}
EOF

# Notification service environment template
cat > "$DIST_DIR/notification-service-env.json" << 'EOF'
{
  "Variables": {
    "DYNAMODB_TABLE_NAME": "${dynamo_table_name}",
    "SNS_TOPIC_ARN": "${sns_topic_arn}",
    "AWS_REGION": "${aws_region}",
    "LOG_LEVEL": "INFO"
  }
}
EOF

# Create deployment script
cat > "$DIST_DIR/deploy-lambda.sh" << 'EOF'
#!/bin/bash

# Lambda deployment script
# Usage: ./deploy-lambda.sh <function-name> <s3-bucket> [environment]

set -e

FUNCTION_NAME="$1"
S3_BUCKET="$2"
ENVIRONMENT="${3:-dev}"

if [ -z "$FUNCTION_NAME" ] || [ -z "$S3_BUCKET" ]; then
    echo "Usage: $0 <function-name> <s3-bucket> [environment]"
    echo "Available functions:"
    ls -1 *.zip | sed 's/.zip$//' | grep -v shared-layer
    exit 1
fi

PACKAGE_FILE="${FUNCTION_NAME}.zip"

if [ ! -f "$PACKAGE_FILE" ]; then
    echo "❌ Package not found: $PACKAGE_FILE"
    exit 1
fi

echo "Uploading $PACKAGE_FILE to S3 bucket: $S3_BUCKET"
aws s3 cp "$PACKAGE_FILE" "s3://$S3_BUCKET/lambda-packages/$PACKAGE_FILE"

echo "✅ Lambda package uploaded successfully"
echo "S3 Location: s3://$S3_BUCKET/lambda-packages/$PACKAGE_FILE"
EOF

chmod +x "$DIST_DIR/deploy-lambda.sh"

# Clean up build directory
rm -rf "$BUILD_DIR"

echo ""
echo "🎉 Lambda build completed successfully!"
echo "📦 Packages created in: $DIST_DIR"
echo ""
echo "Available packages:"
ls -la "$DIST_DIR"/*.zip | awk '{print "  " $9 " (" $5 " bytes)"}'
echo ""
echo "To deploy packages to S3:"
echo "  cd $DIST_DIR"
echo "  ./deploy-lambda.sh <function-name> <s3-bucket>"
echo ""
echo "To upload all packages:"
echo "  aws s3 sync $DIST_DIR s3://<your-bucket>/lambda-packages/ --exclude '*.sh' --exclude '*.json'"