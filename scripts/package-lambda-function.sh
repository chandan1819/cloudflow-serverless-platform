#!/bin/bash

# Individual Lambda function packaging script
# Usage: ./package-lambda-function.sh <function-name> [output-dir]

set -e

FUNCTION_NAME="$1"
OUTPUT_DIR="${2:-./dist/lambda}"
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LAMBDA_SOURCE_DIR="$PROJECT_ROOT/terraform/modules/serverless/lambda_functions"

if [ -z "$FUNCTION_NAME" ]; then
    echo "Usage: $0 <function-name> [output-dir]"
    echo "Available functions:"
    ls -1 "$LAMBDA_SOURCE_DIR" 2>/dev/null || echo "No Lambda functions found"
    exit 1
fi

FUNCTION_DIR="$LAMBDA_SOURCE_DIR/$FUNCTION_NAME"
TEMP_DIR=$(mktemp -d)

echo "Packaging Lambda function: $FUNCTION_NAME"
echo "Source directory: $FUNCTION_DIR"
echo "Output directory: $OUTPUT_DIR"

# Check if function directory exists
if [ ! -d "$FUNCTION_DIR" ]; then
    echo "❌ Function directory not found: $FUNCTION_DIR"
    exit 1
fi

# Create output directory
mkdir -p "$OUTPUT_DIR"

# Copy function code to temp directory
cp -r "$FUNCTION_DIR"/* "$TEMP_DIR/"

# Install dependencies if requirements.txt exists
if [ -f "$TEMP_DIR/requirements.txt" ]; then
    echo "Installing Python dependencies..."
    
    # Check if pip is available
    if ! command -v pip &> /dev/null; then
        echo "❌ pip is not installed. Please install Python and pip."
        exit 1
    fi
    
    # Install dependencies
    pip install -r "$TEMP_DIR/requirements.txt" -t "$TEMP_DIR" --quiet --no-deps --disable-pip-version-check
    
    # Clean up unnecessary files
    find "$TEMP_DIR" -type d -name "__pycache__" -exec rm -rf {} + 2>/dev/null || true
    find "$TEMP_DIR" -type d -name "*.dist-info" -exec rm -rf {} + 2>/dev/null || true
    find "$TEMP_DIR" -type d -name "*.egg-info" -exec rm -rf {} + 2>/dev/null || true
    find "$TEMP_DIR" -name "*.pyc" -delete 2>/dev/null || true
    find "$TEMP_DIR" -name "*.pyo" -delete 2>/dev/null || true
    
    # Remove test directories and documentation
    find "$TEMP_DIR" -type d -name "tests" -exec rm -rf {} + 2>/dev/null || true
    find "$TEMP_DIR" -type d -name "test" -exec rm -rf {} + 2>/dev/null || true
    find "$TEMP_DIR" -name "*.md" -delete 2>/dev/null || true
    find "$TEMP_DIR" -name "LICENSE*" -delete 2>/dev/null || true
    find "$TEMP_DIR" -name "NOTICE*" -delete 2>/dev/null || true
fi

# Create the ZIP package
PACKAGE_FILE="$OUTPUT_DIR/${FUNCTION_NAME}.zip"
echo "Creating package: $PACKAGE_FILE"

cd "$TEMP_DIR"
zip -r "$PACKAGE_FILE" . -q

# Clean up temp directory
rm -rf "$TEMP_DIR"

# Get package size
PACKAGE_SIZE=$(du -h "$PACKAGE_FILE" | cut -f1)
echo "✅ Package created successfully: $PACKAGE_FILE ($PACKAGE_SIZE)"

# Verify the package
echo "Package contents:"
unzip -l "$PACKAGE_FILE" | head -20

# Check package size (Lambda has a 50MB limit for direct upload, 250MB for S3)
PACKAGE_SIZE_BYTES=$(stat -f%z "$PACKAGE_FILE" 2>/dev/null || stat -c%s "$PACKAGE_FILE" 2>/dev/null)
if [ "$PACKAGE_SIZE_BYTES" -gt 52428800 ]; then  # 50MB
    echo "⚠️  Warning: Package size ($PACKAGE_SIZE) exceeds 50MB. You'll need to upload via S3."
elif [ "$PACKAGE_SIZE_BYTES" -gt 262144000 ]; then  # 250MB
    echo "❌ Error: Package size ($PACKAGE_SIZE) exceeds 250MB limit."
    exit 1
else
    echo "✅ Package size is within limits for direct upload."
fi

echo "Package ready for deployment: $PACKAGE_FILE"