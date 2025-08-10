#!/bin/bash

# Build script for packaging the API application for deployment
# This script creates a deployment package that can be uploaded to S3

set -e

# Configuration
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_SOURCE_DIR="$PROJECT_ROOT/src/api"
BUILD_DIR="$PROJECT_ROOT/build"
PACKAGE_NAME="api.zip"

echo "Building API deployment package..."
echo "Project root: $PROJECT_ROOT"
echo "API source: $API_SOURCE_DIR"
echo "Build directory: $BUILD_DIR"

# Clean and create build directory
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/api"

# Copy application files
echo "Copying application files..."
cp -r "$API_SOURCE_DIR"/* "$BUILD_DIR/api/"

# Remove development dependencies and files
echo "Cleaning up development files..."
cd "$BUILD_DIR/api"

# Remove development files
rm -f .env.example
rm -rf node_modules
rm -f *.test.js
rm -rf tests/
rm -rf __tests__/

# Install only production dependencies
echo "Installing production dependencies..."
npm install --production --silent

# Create deployment package
echo "Creating deployment package..."
cd "$BUILD_DIR"
zip -r "$PACKAGE_NAME" api/ -q

# Move package to project root
mv "$PACKAGE_NAME" "$PROJECT_ROOT/"

# Clean up build directory
rm -rf "$BUILD_DIR"

echo "✅ API deployment package created: $PROJECT_ROOT/$PACKAGE_NAME"
echo "Package size: $(du -h "$PROJECT_ROOT/$PACKAGE_NAME" | cut -f1)"

# Optional: Upload to S3 if bucket is specified
if [ ! -z "$1" ]; then
  S3_BUCKET="$1"
  echo "Uploading to S3 bucket: $S3_BUCKET"
  aws s3 cp "$PROJECT_ROOT/$PACKAGE_NAME" "s3://$S3_BUCKET/$PACKAGE_NAME"
  echo "✅ Package uploaded to s3://$S3_BUCKET/$PACKAGE_NAME"
fi

echo "Build completed successfully!"