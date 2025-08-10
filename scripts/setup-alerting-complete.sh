#!/bin/bash

# Complete Alerting Setup Script for AWS Microservices Platform
# This script sets up the complete alerting infrastructure including CloudWatch alarms,
# SNS topics, Lambda alert processor, and Free Tier monitoring

set -e

# Configuration
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ALERT_EMAIL=""
PROJECT_NAME="aws-microservices-platform"
ENVIRONMENT="dev"
AWS_REGION="us-east-1"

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

Set up complete alerting infrastructure for AWS Microservices Platform

OPTIONS:
    -e, --email EMAIL       Email address for alerts (required)
    -p, --project NAME      Project name (default: aws-microservices-platform)
    --environment ENV       Environment name (default: dev)
    --region REGION         AWS region (default: us-east-1)
    --dry-run              Show what would be created without actually creating
    -h, --help             Show this help message

EXAMPLES:
    $0 --email admin@example.com
    $0 -e alerts@company.com --project my-project --environment prod
    $0 --email test@example.com --dry-run

EOF
}

# Function to validate email format
validate_email() {
    local email=$1
    if [[ $email =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
        return 0
    else
        return 1
    fi
}

# Function to check prerequisites
check_prerequisites() {
    print_status "Checking prerequisites..."
    
    # Check AWS CLI
    if ! command -v aws &> /dev/null; then
        print_error "AWS CLI is not installed"
        exit 1
    fi
    
    # Check AWS credentials
    if ! aws sts get-caller-identity &> /dev/null; then
        print_error "AWS credentials not configured"
        exit 1
    fi
    
    # Check Node.js for Lambda packaging
    if ! command -v node &> /dev/null; then
        print_error "Node.js is not installed (required for Lambda packaging)"
        exit 1
    fi
    
    # Check npm
    if ! command -v npm &> /dev/null; then
        print_error "npm is not installed"
        exit 1
    fi
    
    # Check zip
    if ! command -v zip &> /dev/null; then
        print_error "zip is not installed"
        exit 1
    fi
    
    print_success "All prerequisites met"
}

# Function to package Lambda functions
package_lambda_functions() {
    print_status "Packaging Lambda functions..."
    
    # Package alert processor
    local alert_processor_dir="$PROJECT_ROOT/src/lambda/alert-processor"
    if [ -d "$alert_processor_dir" ]; then
        print_status "Packaging alert processor Lambda..."
        cd "$alert_processor_dir"
        
        # Install dependencies if package.json exists
        if [ -f "package.json" ]; then
            npm install --production
        fi
        
        # Create deployment package
        zip -r "$PROJECT_ROOT/alert-processor.zip" . -x "*.test.js" "node_modules/.cache/*"
        
        print_success "Alert processor packaged: alert-processor.zip"
    else
        print_error "Alert processor directory not found: $alert_processor_dir"
        exit 1
    fi
    
    cd "$PROJECT_ROOT"
}

# Function to deploy infrastructure with Terraform
deploy_infrastructure() {
    print_status "Deploying infrastructure with Terraform..."
    
    local terraform_dir="$PROJECT_ROOT/terraform"
    cd "$terraform_dir"
    
    # Initialize Terraform
    print_status "Initializing Terraform..."
    terraform init
    
    # Plan deployment
    print_status "Planning Terraform deployment..."
    terraform plan \
        -var="alert_email=$ALERT_EMAIL" \
        -var="enable_alerts=true" \
        -var="project_name=$PROJECT_NAME" \
        -var="environment=$ENVIRONMENT" \
        -var="aws_region=$AWS_REGION" \
        -out=tfplan
    
    # Apply deployment
    print_status "Applying Terraform deployment..."
    terraform apply tfplan
    
    # Get outputs
    SNS_TOPIC_ARN=$(terraform output -raw sns_topic_arn)
    ALERT_PROCESSOR_ARN=$(terraform output -raw alert_processor_function_name)
    
    print_success "Infrastructure deployed successfully"
    print_status "SNS Topic ARN: $SNS_TOPIC_ARN"
    print_status "Alert Processor: $ALERT_PROCESSOR_ARN"
    
    cd "$PROJECT_ROOT"
}

# Function to set up application-level alerting
setup_application_alerting() {
    print_status "Setting up application-level alerting..."
    
    local api_dir="$PROJECT_ROOT/src/api"
    cd "$api_dir"
    
    # Set environment variables for alerting service
    export SNS_ALERT_TOPIC_ARN="$SNS_TOPIC_ARN"
    export ALERT_EMAIL="$ALERT_EMAIL"
    export NODE_ENV="$ENVIRONMENT"
    export AWS_REGION="$AWS_REGION"
    
    # Run alerting setup script
    if [ -f "scripts/setup-alerting.js" ]; then
        print_status "Running application alerting setup..."
        node scripts/setup-alerting.js setup
        
        print_success "Application alerting configured"
    else
        print_warning "Application alerting script not found, skipping"
    fi
    
    cd "$PROJECT_ROOT"
}

# Function to set up cost monitoring
setup_cost_monitoring() {
    print_status "Setting up cost monitoring..."
    
    if [ -f "$PROJECT_ROOT/scripts/setup-cost-monitoring.sh" ]; then
        print_status "Running cost monitoring setup..."
        bash "$PROJECT_ROOT/scripts/setup-cost-monitoring.sh" \
            --email "$ALERT_EMAIL" \
            --project "$PROJECT_NAME" \
            --environment "$ENVIRONMENT"
        
        print_success "Cost monitoring configured"
    else
        print_warning "Cost monitoring script not found, skipping"
    fi
}

# Function to test alerting system
test_alerting_system() {
    print_status "Testing alerting system..."
    
    local api_dir="$PROJECT_ROOT/src/api"
    cd "$api_dir"
    
    # Set environment variables
    export SNS_ALERT_TOPIC_ARN="$SNS_TOPIC_ARN"
    export NODE_ENV="$ENVIRONMENT"
    export AWS_REGION="$AWS_REGION"
    
    # Run alerting tests
    if [ -f "scripts/setup-alerting.js" ]; then
        print_status "Sending test alert..."
        node scripts/setup-alerting.js test
        
        print_status "Checking alarm states..."
        node scripts/setup-alerting.js check-alarms
        
        print_status "Checking Free Tier usage..."
        node scripts/setup-alerting.js check-freetier
        
        print_success "Alerting system tested successfully"
    else
        print_warning "Cannot test alerting system - setup script not found"
    fi
    
    cd "$PROJECT_ROOT"
}

# Function to create monitoring dashboard
create_monitoring_dashboard() {
    print_status "Creating monitoring dashboard..."
    
    local dashboard_name="${PROJECT_NAME}-${ENVIRONMENT}-monitoring"
    
    # Create comprehensive dashboard
    local dashboard_body=$(cat << EOF
{
  "widgets": [
    {
      "type": "metric",
      "x": 0,
      "y": 0,
      "width": 12,
      "height": 6,
      "properties": {
        "metrics": [
          [ "AWS/EC2", "CPUUtilization", "InstanceId", "$(terraform -chdir=terraform output -raw ec2_instance_id)" ],
          [ "AWS/Lambda", "Duration", "FunctionName", "$(terraform -chdir=terraform output -raw file_processor_function_name)" ],
          [ "AWS/Lambda", "Errors", "FunctionName", "$(terraform -chdir=terraform output -raw file_processor_function_name)" ]
        ],
        "period": 300,
        "stat": "Average",
        "region": "$AWS_REGION",
        "title": "System Performance Metrics"
      }
    },
    {
      "type": "metric",
      "x": 12,
      "y": 0,
      "width": 12,
      "height": 6,
      "properties": {
        "metrics": [
          [ "AWS/DynamoDB", "ConsumedReadCapacityUnits", "TableName", "$(terraform -chdir=terraform output -raw dynamodb_table_name)" ],
          [ "AWS/DynamoDB", "ConsumedWriteCapacityUnits", "TableName", "$(terraform -chdir=terraform output -raw dynamodb_table_name)" ]
        ],
        "period": 300,
        "stat": "Sum",
        "region": "$AWS_REGION",
        "title": "DynamoDB Usage"
      }
    },
    {
      "type": "metric",
      "x": 0,
      "y": 6,
      "width": 24,
      "height": 6,
      "properties": {
        "metrics": [
          [ "AWS/MicroservicesAPI", "ApiRequests", "Environment", "$ENVIRONMENT" ],
          [ "AWS/MicroservicesAPI", "ApiErrors", "Environment", "$ENVIRONMENT" ],
          [ "AWS/MicroservicesAPI", "ApiResponseTime", "Environment", "$ENVIRONMENT" ]
        ],
        "period": 300,
        "stat": "Sum",
        "region": "$AWS_REGION",
        "title": "Application Metrics"
      }
    }
  ]
}
EOF
)
    
    aws cloudwatch put-dashboard \
        --dashboard-name "$dashboard_name" \
        --dashboard-body "$dashboard_body"
    
    if [ $? -eq 0 ]; then
        print_success "Monitoring dashboard created: $dashboard_name"
        echo "  View at: https://console.aws.amazon.com/cloudwatch/home?region=$AWS_REGION#dashboards:name=$dashboard_name"
    else
        print_warning "Failed to create monitoring dashboard"
    fi
}

# Function to display setup summary
show_setup_summary() {
    echo ""
    print_success "🎉 Complete alerting setup finished!"
    echo ""
    print_status "What was configured:"
    echo "  ✅ Terraform infrastructure with alerting modules"
    echo "  ✅ SNS topic for alerts: $SNS_TOPIC_ARN"
    echo "  ✅ Lambda alert processor function"
    echo "  ✅ CloudWatch alarms for system metrics"
    echo "  ✅ Free Tier usage monitoring"
    echo "  ✅ Cost monitoring and budgets"
    echo "  ✅ Application-level alerting service"
    echo "  ✅ Monitoring dashboard"
    echo ""
    print_status "Alert destinations:"
    echo "  📧 Email: $ALERT_EMAIL"
    echo "  📊 CloudWatch Dashboard: https://console.aws.amazon.com/cloudwatch/home?region=$AWS_REGION"
    echo "  💰 AWS Budgets: https://console.aws.amazon.com/billing/home#/budgets"
    echo ""
    print_status "Next steps:"
    echo "  1. Check your email and confirm SNS subscription"
    echo "  2. Review the CloudWatch dashboard"
    echo "  3. Test the application to generate metrics"
    echo "  4. Monitor AWS Billing Console for cost tracking"
    echo "  5. Run 'npm test' in src/api to verify alerting tests pass"
    echo ""
    print_status "Useful commands:"
    echo "  • Test alerting: cd src/api && node scripts/setup-alerting.js test"
    echo "  • Check alarms: cd src/api && node scripts/setup-alerting.js check-alarms"
    echo "  • Check Free Tier: cd src/api && node scripts/setup-alerting.js check-freetier"
    echo "  • Optimize costs: ./scripts/optimize-costs.sh"
    echo ""
    print_warning "Important reminders:"
    echo "  - Monitor your AWS costs regularly"
    echo "  - Free Tier limits reset monthly"
    echo "  - Stop EC2 instances when not needed"
    echo "  - Review and adjust alarm thresholds as needed"
}

# Parse command line arguments
DRY_RUN=false

while [[ $# -gt 0 ]]; do
    case $1 in
        -e|--email)
            ALERT_EMAIL="$2"
            shift 2
            ;;
        -p|--project)
            PROJECT_NAME="$2"
            shift 2
            ;;
        --environment)
            ENVIRONMENT="$2"
            shift 2
            ;;
        --region)
            AWS_REGION="$2"
            shift 2
            ;;
        --dry-run)
            DRY_RUN=true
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
if [ -z "$ALERT_EMAIL" ]; then
    print_error "Email address is required"
    show_usage
    exit 1
fi

if ! validate_email "$ALERT_EMAIL"; then
    print_error "Invalid email address format"
    exit 1
fi

# Main execution
echo "🚨 Setting up complete alerting infrastructure for AWS Microservices Platform"
echo ""
print_status "Configuration:"
echo "  Project: $PROJECT_NAME"
echo "  Environment: $ENVIRONMENT"
echo "  Region: $AWS_REGION"
echo "  Alert email: $ALERT_EMAIL"
echo ""

if [ "$DRY_RUN" = true ]; then
    print_status "DRY RUN - No resources will be created"
    echo ""
    print_status "Would execute:"
    echo "  1. Check prerequisites"
    echo "  2. Package Lambda functions"
    echo "  3. Deploy Terraform infrastructure"
    echo "  4. Set up application alerting"
    echo "  5. Configure cost monitoring"
    echo "  6. Test alerting system"
    echo "  7. Create monitoring dashboard"
    exit 0
fi

# Execute setup steps
check_prerequisites
package_lambda_functions
deploy_infrastructure
setup_application_alerting
setup_cost_monitoring
test_alerting_system
create_monitoring_dashboard

show_setup_summary