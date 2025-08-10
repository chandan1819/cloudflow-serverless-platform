#!/bin/bash

# Environment Validation Script for AWS Microservices Platform
# This script validates the environment setup and prerequisites

set -e

# Configuration
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIN_TERRAFORM_VERSION="1.0.0"
MIN_NODE_VERSION="18.0.0"
MIN_AWS_CLI_VERSION="2.0.0"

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

# Function to compare versions
version_compare() {
    local version1=$1
    local version2=$2
    
    if [ "$(printf '%s\n' "$version1" "$version2" | sort -V | head -n1)" = "$version2" ]; then
        return 0  # version1 >= version2
    else
        return 1  # version1 < version2
    fi
}

# Function to check command availability
check_command() {
    local cmd=$1
    local name=$2
    
    if command -v "$cmd" &> /dev/null; then
        print_success "$name is installed"
        return 0
    else
        print_error "$name is not installed"
        return 1
    fi
}

# Function to check Terraform
check_terraform() {
    print_status "Checking Terraform..."
    
    if ! check_command "terraform" "Terraform"; then
        echo "  Install from: https://www.terraform.io/downloads.html"
        return 1
    fi
    
    local tf_version=$(terraform version -json | jq -r '.terraform_version' 2>/dev/null || terraform version | head -n1 | cut -d' ' -f2 | sed 's/v//')
    
    if version_compare "$tf_version" "$MIN_TERRAFORM_VERSION"; then
        print_success "Terraform version $tf_version meets minimum requirement ($MIN_TERRAFORM_VERSION)"
    else
        print_error "Terraform version $tf_version is below minimum requirement ($MIN_TERRAFORM_VERSION)"
        return 1
    fi
    
    # Check Terraform configuration
    cd "$PROJECT_ROOT/terraform"
    
    if terraform validate &> /dev/null; then
        print_success "Terraform configuration is valid"
    else
        print_error "Terraform configuration validation failed"
        terraform validate
        return 1
    fi
    
    return 0
}

# Function to check AWS CLI
check_aws_cli() {
    print_status "Checking AWS CLI..."
    
    if ! check_command "aws" "AWS CLI"; then
        echo "  Install from: https://aws.amazon.com/cli/"
        return 1
    fi
    
    local aws_version=$(aws --version 2>&1 | cut -d' ' -f1 | cut -d'/' -f2)
    
    if version_compare "$aws_version" "$MIN_AWS_CLI_VERSION"; then
        print_success "AWS CLI version $aws_version meets minimum requirement ($MIN_AWS_CLI_VERSION)"
    else
        print_warning "AWS CLI version $aws_version is below recommended version ($MIN_AWS_CLI_VERSION)"
    fi
    
    # Check AWS credentials
    if aws sts get-caller-identity &> /dev/null; then
        local account_id=$(aws sts get-caller-identity --query Account --output text)
        local user_arn=$(aws sts get-caller-identity --query Arn --output text)
        print_success "AWS credentials are configured"
        echo "  Account ID: $account_id"
        echo "  User/Role: $user_arn"
    else
        print_error "AWS credentials are not configured"
        echo "  Run: aws configure"
        return 1
    fi
    
    # Check AWS region
    local aws_region=$(aws configure get region)
    if [ -n "$aws_region" ]; then
        print_success "AWS region is set to: $aws_region"
    else
        print_warning "AWS region is not set"
        echo "  Run: aws configure set region us-east-1"
    fi
    
    return 0
}

# Function to check Node.js
check_nodejs() {
    print_status "Checking Node.js..."
    
    if ! check_command "node" "Node.js"; then
        echo "  Install from: https://nodejs.org/"
        return 1
    fi
    
    local node_version=$(node --version | sed 's/v//')
    
    if version_compare "$node_version" "$MIN_NODE_VERSION"; then
        print_success "Node.js version $node_version meets minimum requirement ($MIN_NODE_VERSION)"
    else
        print_error "Node.js version $node_version is below minimum requirement ($MIN_NODE_VERSION)"
        return 1
    fi
    
    # Check npm
    if check_command "npm" "npm"; then
        local npm_version=$(npm --version)
        print_success "npm version $npm_version is available"
    fi
    
    return 0
}

# Function to check AWS permissions
check_aws_permissions() {
    print_status "Checking AWS permissions..."
    
    local permissions_ok=true
    
    # Test EC2 permissions
    if aws ec2 describe-regions --region us-east-1 &> /dev/null; then
        print_success "EC2 permissions: OK"
    else
        print_error "EC2 permissions: FAILED"
        permissions_ok=false
    fi
    
    # Test S3 permissions
    if aws s3 ls &> /dev/null; then
        print_success "S3 permissions: OK"
    else
        print_error "S3 permissions: FAILED"
        permissions_ok=false
    fi
    
    # Test Lambda permissions
    if aws lambda list-functions &> /dev/null; then
        print_success "Lambda permissions: OK"
    else
        print_error "Lambda permissions: FAILED"
        permissions_ok=false
    fi
    
    # Test DynamoDB permissions
    if aws dynamodb list-tables &> /dev/null; then
        print_success "DynamoDB permissions: OK"
    else
        print_error "DynamoDB permissions: FAILED"
        permissions_ok=false
    fi
    
    # Test IAM permissions
    if aws iam get-user &> /dev/null; then
        print_success "IAM permissions: OK"
    else
        print_warning "IAM permissions: Limited (may affect some operations)"
    fi
    
    if [ "$permissions_ok" = false ]; then
        print_error "Some AWS permissions are missing"
        echo "  Required permissions:"
        echo "    - EC2: Full access"
        echo "    - S3: Full access"
        echo "    - Lambda: Full access"
        echo "    - DynamoDB: Full access"
        echo "    - IAM: Role creation and management"
        echo "    - CloudWatch: Full access"
        echo "    - API Gateway: Full access"
        return 1
    fi
    
    return 0
}

# Function to check Free Tier eligibility
check_free_tier() {
    print_status "Checking AWS Free Tier eligibility..."
    
    local account_id=$(aws sts get-caller-identity --query Account --output text)
    
    # Check account age (Free Tier is available for 12 months from account creation)
    # Note: This is a simplified check - actual Free Tier eligibility is more complex
    print_warning "Free Tier eligibility check is manual"
    echo "  Please verify in AWS Billing Console:"
    echo "    1. Go to AWS Billing Console"
    echo "    2. Check 'Free Tier' section"
    echo "    3. Ensure you have remaining Free Tier credits"
    echo "  Account ID: $account_id"
    
    # Check current usage for key services
    print_status "Checking current resource usage..."
    
    # EC2 instances
    local ec2_count=$(aws ec2 describe-instances --query 'Reservations[].Instances[?State.Name!=`terminated`]' --output json | jq length)
    echo "  Running EC2 instances: $ec2_count (Free Tier: 750 hours/month for t2.micro)"
    
    # S3 buckets
    local s3_count=$(aws s3 ls | wc -l)
    echo "  S3 buckets: $s3_count (Free Tier: 5GB storage, 20,000 GET, 2,000 PUT requests/month)"
    
    # Lambda functions
    local lambda_count=$(aws lambda list-functions --query 'Functions' --output json | jq length)
    echo "  Lambda functions: $lambda_count (Free Tier: 1M requests, 400,000 GB-seconds/month)"
    
    # DynamoDB tables
    local dynamo_count=$(aws dynamodb list-tables --query 'TableNames' --output json | jq length)
    echo "  DynamoDB tables: $dynamo_count (Free Tier: 25GB storage, 25 RCU/WCU)"
    
    return 0
}

# Function to check project structure
check_project_structure() {
    print_status "Checking project structure..."
    
    local structure_ok=true
    
    # Check required directories
    local required_dirs=("terraform" "src/api" "src/lambda" "scripts" "docs")
    for dir in "${required_dirs[@]}"; do
        if [ -d "$PROJECT_ROOT/$dir" ]; then
            print_success "Directory exists: $dir"
        else
            print_error "Missing directory: $dir"
            structure_ok=false
        fi
    done
    
    # Check required files
    local required_files=(
        "terraform/main.tf"
        "terraform/variables.tf"
        "terraform/outputs.tf"
        "src/api/package.json"
        "src/api/server.js"
        "README.md"
    )
    
    for file in "${required_files[@]}"; do
        if [ -f "$PROJECT_ROOT/$file" ]; then
            print_success "File exists: $file"
        else
            print_error "Missing file: $file"
            structure_ok=false
        fi
    done
    
    if [ "$structure_ok" = false ]; then
        print_error "Project structure is incomplete"
        return 1
    fi
    
    return 0
}

# Function to check dependencies
check_dependencies() {
    print_status "Checking project dependencies..."
    
    # Check API dependencies
    if [ -f "$PROJECT_ROOT/src/api/package.json" ]; then
        cd "$PROJECT_ROOT/src/api"
        if [ -d "node_modules" ]; then
            print_success "API dependencies are installed"
        else
            print_warning "API dependencies not installed"
            echo "  Run: cd src/api && npm install"
        fi
    fi
    
    # Check Lambda dependencies
    local lambda_dirs=("file-processor" "notification-service")
    for lambda_dir in "${lambda_dirs[@]}"; do
        if [ -f "$PROJECT_ROOT/src/lambda/$lambda_dir/package.json" ]; then
            cd "$PROJECT_ROOT/src/lambda/$lambda_dir"
            if [ -d "node_modules" ]; then
                print_success "Lambda $lambda_dir dependencies are installed"
            else
                print_warning "Lambda $lambda_dir dependencies not installed"
                echo "  Run: cd src/lambda/$lambda_dir && npm install"
            fi
        fi
    done
    
    return 0
}

# Function to check optional tools
check_optional_tools() {
    print_status "Checking optional tools..."
    
    # Check jq
    if check_command "jq" "jq"; then
        echo "  Used for JSON processing in scripts"
    else
        print_warning "jq is not installed (optional but recommended)"
        echo "  Install: brew install jq (macOS) or apt-get install jq (Ubuntu)"
    fi
    
    # Check git
    if check_command "git" "Git"; then
        local git_version=$(git --version | cut -d' ' -f3)
        print_success "Git version $git_version is available"
    else
        print_warning "Git is not installed (recommended for version control)"
    fi
    
    # Check curl
    if check_command "curl" "curl"; then
        echo "  Used for API testing"
    else
        print_warning "curl is not installed (useful for API testing)"
    fi
    
    return 0
}

# Function to run comprehensive validation
run_validation() {
    local validation_passed=true
    
    echo "🔍 Starting environment validation for AWS Microservices Platform..."
    echo ""
    
    # Core requirements
    if ! check_terraform; then
        validation_passed=false
    fi
    echo ""
    
    if ! check_aws_cli; then
        validation_passed=false
    fi
    echo ""
    
    if ! check_nodejs; then
        validation_passed=false
    fi
    echo ""
    
    if ! check_aws_permissions; then
        validation_passed=false
    fi
    echo ""
    
    # Project structure
    if ! check_project_structure; then
        validation_passed=false
    fi
    echo ""
    
    # Dependencies
    check_dependencies
    echo ""
    
    # Free Tier check
    check_free_tier
    echo ""
    
    # Optional tools
    check_optional_tools
    echo ""
    
    # Summary
    if [ "$validation_passed" = true ]; then
        print_success "🎉 Environment validation passed!"
        echo ""
        print_status "Your environment is ready for deployment. Next steps:"
        echo "  1. Review terraform.tfvars.example and create your terraform.tfvars"
        echo "  2. Run: ./scripts/deploy.sh"
        echo "  3. Monitor deployment in AWS Console"
        echo ""
        return 0
    else
        print_error "❌ Environment validation failed!"
        echo ""
        print_status "Please fix the issues above before proceeding with deployment."
        echo ""
        return 1
    fi
}

# Function to show usage
show_usage() {
    cat << EOF
Usage: $0 [OPTIONS]

Validate environment setup for AWS Microservices Platform deployment

OPTIONS:
    --quick             Run quick validation (skip optional checks)
    --fix-permissions   Show commands to fix common permission issues
    --install-deps      Install missing dependencies where possible
    -h, --help          Show this help message

EXAMPLES:
    $0                  # Run full validation
    $0 --quick          # Run quick validation
    $0 --fix-permissions # Show permission fix commands

EOF
}

# Function to show permission fix commands
show_permission_fixes() {
    cat << EOF
Common AWS Permission Issues and Fixes:

1. Create IAM user with programmatic access:
   - Go to AWS Console > IAM > Users > Add User
   - Select "Programmatic access"
   - Attach policies: PowerUserAccess or specific service policies

2. Required IAM policies for this project:
   - AmazonEC2FullAccess
   - AmazonS3FullAccess
   - AWSLambda_FullAccess
   - AmazonDynamoDBFullAccess
   - CloudWatchFullAccess
   - AmazonAPIGatewayAdministrator
   - IAMFullAccess (or custom role creation policy)

3. Configure AWS CLI:
   aws configure
   # Enter Access Key ID, Secret Access Key, Region, Output format

4. Test permissions:
   aws sts get-caller-identity
   aws ec2 describe-regions --region us-east-1

EOF
}

# Function to install dependencies
install_dependencies() {
    print_status "Installing project dependencies..."
    
    # Install API dependencies
    if [ -f "$PROJECT_ROOT/src/api/package.json" ]; then
        print_status "Installing API dependencies..."
        cd "$PROJECT_ROOT/src/api"
        npm install
        print_success "API dependencies installed"
    fi
    
    # Install Lambda dependencies
    local lambda_dirs=("file-processor" "notification-service")
    for lambda_dir in "${lambda_dirs[@]}"; do
        if [ -f "$PROJECT_ROOT/src/lambda/$lambda_dir/package.json" ]; then
            print_status "Installing Lambda $lambda_dir dependencies..."
            cd "$PROJECT_ROOT/src/lambda/$lambda_dir"
            npm install
            print_success "Lambda $lambda_dir dependencies installed"
        fi
    done
    
    print_success "All dependencies installed"
}

# Parse command line arguments
QUICK_MODE=false
SHOW_PERMISSION_FIXES=false
INSTALL_DEPS=false

while [[ $# -gt 0 ]]; do
    case $1 in
        --quick)
            QUICK_MODE=true
            shift
            ;;
        --fix-permissions)
            SHOW_PERMISSION_FIXES=true
            shift
            ;;
        --install-deps)
            INSTALL_DEPS=true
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

# Main execution
if [ "$SHOW_PERMISSION_FIXES" = true ]; then
    show_permission_fixes
    exit 0
fi

if [ "$INSTALL_DEPS" = true ]; then
    install_dependencies
    exit 0
fi

# Run validation
if [ "$QUICK_MODE" = true ]; then
    print_status "Running quick validation..."
    check_terraform && check_aws_cli && check_nodejs
else
    run_validation
fi