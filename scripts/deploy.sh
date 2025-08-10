#!/bin/bash

# AWS Microservices Platform Deployment Script
# This script automates the deployment of the infrastructure and application

set -e

echo "🚀 Starting AWS Microservices Platform deployment..."

# Check prerequisites
echo "📋 Checking prerequisites..."

if ! command -v terraform &> /dev/null; then
    echo "❌ Terraform is not installed. Please install Terraform >= 1.0"
    exit 1
fi

if ! command -v aws &> /dev/null; then
    echo "❌ AWS CLI is not installed. Please install AWS CLI"
    exit 1
fi

# Check AWS credentials
if ! aws sts get-caller-identity &> /dev/null; then
    echo "❌ AWS credentials not configured. Please run 'aws configure'"
    exit 1
fi

echo "✅ Prerequisites check passed"

# Navigate to terraform directory
cd terraform

# Initialize Terraform
echo "🔧 Initializing Terraform..."
terraform init

# Validate configuration
echo "🔍 Validating Terraform configuration..."
terraform validate

# Plan deployment
echo "📋 Planning infrastructure deployment..."
terraform plan -out=tfplan

# Apply deployment
echo "🚀 Deploying infrastructure..."
terraform apply tfplan

# Clean up plan file
rm -f tfplan

echo "✅ Deployment completed successfully!"
echo "📊 Getting deployment outputs..."
terraform output

echo ""
echo "🎉 AWS Microservices Platform deployed successfully!"
echo "📝 Next steps:"
echo "   1. Check the outputs above for access URLs"
echo "   2. Deploy your application code to the EC2 instance"
echo "   3. Test the API endpoints"
echo "   4. Monitor the application in CloudWatch"
echo ""
echo "💡 To destroy the infrastructure later, run: terraform destroy"