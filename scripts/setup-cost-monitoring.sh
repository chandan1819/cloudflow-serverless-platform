#!/bin/bash

# Cost Monitoring and Alerting Setup Script
# This script sets up AWS cost monitoring and Free Tier usage alerts

set -e

# Configuration
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ALERT_EMAIL=""
BUDGET_AMOUNT="5.00"  # Default budget in USD
PROJECT_NAME="aws-microservices"
ENVIRONMENT="dev"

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

Set up cost monitoring and Free Tier usage alerts for AWS Microservices Platform

OPTIONS:
    -e, --email EMAIL       Email address for cost alerts (required)
    -b, --budget AMOUNT     Budget amount in USD (default: 5.00)
    -p, --project NAME      Project name (default: aws-microservices)
    --environment ENV       Environment name (default: dev)
    --dry-run              Show what would be created without actually creating
    -h, --help             Show this help message

EXAMPLES:
    $0 --email admin@example.com --budget 10.00
    $0 -e alerts@company.com -b 25.00 --project my-project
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

# Function to create SNS topic for cost alerts
create_sns_topic() {
    local topic_name="${PROJECT_NAME}-${ENVIRONMENT}-cost-alerts"
    
    print_status "Creating SNS topic for cost alerts..."
    
    # Create SNS topic
    local topic_arn=$(aws sns create-topic --name "$topic_name" --query 'TopicArn' --output text)
    
    if [ $? -eq 0 ]; then
        print_success "SNS topic created: $topic_arn"
        
        # Subscribe email to topic
        print_status "Subscribing email to SNS topic..."
        aws sns subscribe \
            --topic-arn "$topic_arn" \
            --protocol email \
            --notification-endpoint "$ALERT_EMAIL"
        
        print_success "Email subscription created (check your email for confirmation)"
        
        # Set topic attributes for better delivery
        aws sns set-topic-attributes \
            --topic-arn "$topic_arn" \
            --attribute-name DisplayName \
            --attribute-value "AWS Cost Alerts - $PROJECT_NAME"
        
        echo "$topic_arn"
    else
        print_error "Failed to create SNS topic"
        return 1
    fi
}

# Function to create budget with alerts
create_budget() {
    local topic_arn=$1
    local budget_name="${PROJECT_NAME}-${ENVIRONMENT}-budget"
    
    print_status "Creating AWS budget with alerts..."
    
    # Create budget JSON configuration
    local budget_config=$(cat << EOF
{
  "BudgetName": "$budget_name",
  "BudgetLimit": {
    "Amount": "$BUDGET_AMOUNT",
    "Unit": "USD"
  },
  "TimeUnit": "MONTHLY",
  "TimePeriod": {
    "Start": "$(date -u +%Y-%m-01T00:00:00Z)",
    "End": "2030-12-31T23:59:59Z"
  },
  "BudgetType": "COST",
  "CostFilters": {
    "TagKey": ["Project"],
    "TagValue": ["$PROJECT_NAME"]
  }
}
EOF
)
    
    # Create notifications JSON
    local notifications_config=$(cat << EOF
[
  {
    "Notification": {
      "NotificationType": "ACTUAL",
      "ComparisonOperator": "GREATER_THAN",
      "Threshold": 80,
      "ThresholdType": "PERCENTAGE"
    },
    "Subscribers": [
      {
        "SubscriptionType": "EMAIL",
        "Address": "$ALERT_EMAIL"
      },
      {
        "SubscriptionType": "SNS",
        "Address": "$topic_arn"
      }
    ]
  },
  {
    "Notification": {
      "NotificationType": "FORECASTED",
      "ComparisonOperator": "GREATER_THAN",
      "Threshold": 100,
      "ThresholdType": "PERCENTAGE"
    },
    "Subscribers": [
      {
        "SubscriptionType": "EMAIL",
        "Address": "$ALERT_EMAIL"
      },
      {
        "SubscriptionType": "SNS",
        "Address": "$topic_arn"
      }
    ]
  }
]
EOF
)
    
    # Create budget
    aws budgets create-budget \
        --account-id "$(aws sts get-caller-identity --query Account --output text)" \
        --budget "$budget_config" \
        --notifications-with-subscribers "$notifications_config"
    
    if [ $? -eq 0 ]; then
        print_success "Budget created: $budget_name"
        print_status "Budget details:"
        echo "  - Amount: \$$BUDGET_AMOUNT USD per month"
        echo "  - Alert at 80% of budget (actual spend)"
        echo "  - Alert at 100% of budget (forecasted spend)"
        echo "  - Filtered by Project tag: $PROJECT_NAME"
    else
        print_error "Failed to create budget"
        return 1
    fi
}

# Function to create CloudWatch billing alarms
create_billing_alarms() {
    local topic_arn=$1
    
    print_status "Creating CloudWatch billing alarms..."
    
    # Enable billing metrics (required for billing alarms)
    print_status "Note: Billing metrics must be enabled in AWS Console"
    print_warning "Go to CloudWatch > Billing > Enable billing alerts"
    
    # Create alarm for estimated charges
    local alarm_name="${PROJECT_NAME}-${ENVIRONMENT}-estimated-charges"
    
    aws cloudwatch put-metric-alarm \
        --alarm-name "$alarm_name" \
        --alarm-description "Alert when estimated charges exceed threshold" \
        --metric-name EstimatedCharges \
        --namespace AWS/Billing \
        --statistic Maximum \
        --period 86400 \
        --threshold "$BUDGET_AMOUNT" \
        --comparison-operator GreaterThanThreshold \
        --evaluation-periods 1 \
        --alarm-actions "$topic_arn" \
        --dimensions Name=Currency,Value=USD
    
    if [ $? -eq 0 ]; then
        print_success "CloudWatch billing alarm created: $alarm_name"
    else
        print_warning "Failed to create CloudWatch billing alarm (billing metrics may not be enabled)"
    fi
}

# Function to create Free Tier usage alerts
create_free_tier_alerts() {
    local topic_arn=$1
    
    print_status "Creating Free Tier usage alerts..."
    
    # EC2 instance hours alarm (Free Tier: 750 hours/month)
    aws cloudwatch put-metric-alarm \
        --alarm-name "${PROJECT_NAME}-${ENVIRONMENT}-ec2-hours" \
        --alarm-description "Alert when EC2 usage approaches Free Tier limit" \
        --metric-name CPUUtilization \
        --namespace AWS/EC2 \
        --statistic Average \
        --period 3600 \
        --threshold 1 \
        --comparison-operator GreaterThanThreshold \
        --evaluation-periods 600 \
        --alarm-actions "$topic_arn" \
        --treat-missing-data notBreaching
    
    # Lambda invocations alarm (Free Tier: 1M requests/month)
    aws cloudwatch put-metric-alarm \
        --alarm-name "${PROJECT_NAME}-${ENVIRONMENT}-lambda-invocations" \
        --alarm-description "Alert when Lambda invocations approach Free Tier limit" \
        --metric-name Invocations \
        --namespace AWS/Lambda \
        --statistic Sum \
        --period 86400 \
        --threshold 800000 \
        --comparison-operator GreaterThanThreshold \
        --evaluation-periods 1 \
        --alarm-actions "$topic_arn"
    
    # DynamoDB read capacity alarm (Free Tier: 25 RCU)
    aws cloudwatch put-metric-alarm \
        --alarm-name "${PROJECT_NAME}-${ENVIRONMENT}-dynamodb-reads" \
        --alarm-description "Alert when DynamoDB reads approach Free Tier limit" \
        --metric-name ConsumedReadCapacityUnits \
        --namespace AWS/DynamoDB \
        --statistic Sum \
        --period 3600 \
        --threshold 20 \
        --comparison-operator GreaterThanThreshold \
        --evaluation-periods 1 \
        --alarm-actions "$topic_arn"
    
    print_success "Free Tier usage alerts created"
}

# Function to create cost monitoring dashboard
create_cost_dashboard() {
    print_status "Creating cost monitoring dashboard..."
    
    local dashboard_name="${PROJECT_NAME}-${ENVIRONMENT}-cost-monitoring"
    
    # Dashboard JSON configuration
    local dashboard_body=$(cat << 'EOF'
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
          [ "AWS/Billing", "EstimatedCharges", "Currency", "USD" ]
        ],
        "period": 86400,
        "stat": "Maximum",
        "region": "us-east-1",
        "title": "Estimated Monthly Charges",
        "yAxis": {
          "left": {
            "min": 0
          }
        }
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
          [ "AWS/EC2", "CPUUtilization", { "stat": "Average" } ],
          [ "AWS/Lambda", "Duration", { "stat": "Average" } ],
          [ "AWS/DynamoDB", "ConsumedReadCapacityUnits", { "stat": "Sum" } ]
        ],
        "period": 3600,
        "region": "us-east-1",
        "title": "Service Usage Metrics",
        "yAxis": {
          "left": {
            "min": 0
          }
        }
      }
    },
    {
      "type": "log",
      "x": 0,
      "y": 6,
      "width": 24,
      "height": 6,
      "properties": {
        "query": "SOURCE '/aws/lambda/file-processor' | fields @timestamp, @message\n| filter @message like /ERROR/\n| sort @timestamp desc\n| limit 20",
        "region": "us-east-1",
        "title": "Recent Errors",
        "view": "table"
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
        print_success "Cost monitoring dashboard created: $dashboard_name"
        echo "  View at: https://console.aws.amazon.com/cloudwatch/home?region=us-east-1#dashboards:name=$dashboard_name"
    else
        print_warning "Failed to create dashboard"
    fi
}

# Function to create cost optimization recommendations
create_cost_optimization_script() {
    print_status "Creating cost optimization script..."
    
    local script_path="$PROJECT_ROOT/scripts/optimize-costs.sh"
    
    cat > "$script_path" << 'EOF'
#!/bin/bash

# Cost Optimization Script for AWS Microservices Platform
# This script provides recommendations and actions to optimize costs

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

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

echo "💰 AWS Cost Optimization Recommendations"
echo ""

# Check EC2 instances
print_status "Checking EC2 instances..."
RUNNING_INSTANCES=$(aws ec2 describe-instances --query 'Reservations[].Instances[?State.Name==`running`].[InstanceId,InstanceType,LaunchTime]' --output table)
if [ -n "$RUNNING_INSTANCES" ]; then
    echo "$RUNNING_INSTANCES"
    print_warning "Consider stopping instances when not in use"
else
    print_success "No running EC2 instances found"
fi

# Check Elastic IPs
print_status "Checking Elastic IPs..."
UNASSOCIATED_EIPS=$(aws ec2 describe-addresses --query 'Addresses[?AssociationId==null].[PublicIp,AllocationId]' --output table)
if [ -n "$UNASSOCIATED_EIPS" ]; then
    echo "$UNASSOCIATED_EIPS"
    print_warning "Unassociated Elastic IPs incur charges - consider releasing them"
else
    print_success "All Elastic IPs are associated"
fi

# Check NAT Gateways
print_status "Checking NAT Gateways..."
NAT_GATEWAYS=$(aws ec2 describe-nat-gateways --query 'NatGateways[?State==`available`].[NatGatewayId,SubnetId,State]' --output table)
if [ -n "$NAT_GATEWAYS" ]; then
    echo "$NAT_GATEWAYS"
    print_warning "NAT Gateways incur hourly charges - consider if they're necessary"
else
    print_success "No NAT Gateways found"
fi

# Check S3 storage
print_status "Checking S3 storage..."
S3_BUCKETS=$(aws s3 ls)
if [ -n "$S3_BUCKETS" ]; then
    echo "$S3_BUCKETS"
    for bucket in $(aws s3 ls | awk '{print $3}'); do
        SIZE=$(aws s3 ls s3://$bucket --recursive --human-readable --summarize | grep "Total Size" | awk '{print $3, $4}')
        echo "  $bucket: $SIZE"
    done
    print_status "Consider setting up lifecycle policies for old objects"
else
    print_success "No S3 buckets found"
fi

# Check Lambda functions
print_status "Checking Lambda functions..."
LAMBDA_FUNCTIONS=$(aws lambda list-functions --query 'Functions[].FunctionName' --output text)
if [ -n "$LAMBDA_FUNCTIONS" ]; then
    echo "Lambda functions: $LAMBDA_FUNCTIONS"
    print_status "Lambda is pay-per-use - optimize memory allocation and execution time"
else
    print_success "No Lambda functions found"
fi

# Check DynamoDB tables
print_status "Checking DynamoDB tables..."
DYNAMO_TABLES=$(aws dynamodb list-tables --query 'TableNames' --output text)
if [ -n "$DYNAMO_TABLES" ]; then
    echo "DynamoDB tables: $DYNAMO_TABLES"
    for table in $DYNAMO_TABLES; do
        BILLING_MODE=$(aws dynamodb describe-table --table-name $table --query 'Table.BillingModeSummary.BillingMode' --output text)
        echo "  $table: $BILLING_MODE"
    done
    print_status "Pay-per-request is often more cost-effective for variable workloads"
else
    print_success "No DynamoDB tables found"
fi

echo ""
print_status "💡 Cost Optimization Tips:"
echo "  1. Stop EC2 instances when not needed"
echo "  2. Use t2.micro instances for Free Tier eligibility"
echo "  3. Set up S3 lifecycle policies"
echo "  4. Monitor CloudWatch logs retention"
echo "  5. Use DynamoDB pay-per-request billing"
echo "  6. Release unassociated Elastic IPs"
echo "  7. Consider removing NAT Gateways if not needed"
echo "  8. Optimize Lambda memory allocation"
echo "  9. Set up billing alerts"
echo "  10. Regularly review AWS Cost Explorer"

EOF
    
    chmod +x "$script_path"
    print_success "Cost optimization script created: $script_path"
}

# Function to display setup summary
show_setup_summary() {
    local topic_arn=$1
    
    echo ""
    print_success "🎉 Cost monitoring setup completed!"
    echo ""
    print_status "What was created:"
    echo "  ✅ SNS topic for cost alerts: $topic_arn"
    echo "  ✅ AWS Budget with email notifications"
    echo "  ✅ CloudWatch billing alarms"
    echo "  ✅ Free Tier usage alerts"
    echo "  ✅ Cost monitoring dashboard"
    echo "  ✅ Cost optimization script"
    echo ""
    print_status "Next steps:"
    echo "  1. Check your email and confirm SNS subscription"
    echo "  2. Enable billing metrics in CloudWatch console"
    echo "  3. Review the cost monitoring dashboard"
    echo "  4. Run ./scripts/optimize-costs.sh regularly"
    echo "  5. Monitor AWS Billing Console for detailed cost breakdown"
    echo ""
    print_warning "Important reminders:"
    echo "  - Free Tier limits reset monthly"
    echo "  - Some services have daily limits within the monthly quota"
    echo "  - Always destroy resources when not needed"
    echo "  - Monitor costs regularly to avoid surprises"
}

# Parse command line arguments
DRY_RUN=false

while [[ $# -gt 0 ]]; do
    case $1 in
        -e|--email)
            ALERT_EMAIL="$2"
            shift 2
            ;;
        -b|--budget)
            BUDGET_AMOUNT="$2"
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

# Check AWS CLI
if ! command -v aws &> /dev/null; then
    print_error "AWS CLI is not installed"
    exit 1
fi

if ! aws sts get-caller-identity &> /dev/null; then
    print_error "AWS credentials not configured"
    exit 1
fi

# Main execution
echo "💰 Setting up cost monitoring for AWS Microservices Platform"
echo ""
print_status "Configuration:"
echo "  Project: $PROJECT_NAME"
echo "  Environment: $ENVIRONMENT"
echo "  Alert email: $ALERT_EMAIL"
echo "  Budget amount: \$$BUDGET_AMOUNT USD"
echo ""

if [ "$DRY_RUN" = true ]; then
    print_status "DRY RUN - No resources will be created"
    echo ""
    print_status "Would create:"
    echo "  - SNS topic: ${PROJECT_NAME}-${ENVIRONMENT}-cost-alerts"
    echo "  - AWS Budget: ${PROJECT_NAME}-${ENVIRONMENT}-budget"
    echo "  - CloudWatch alarms for billing and Free Tier usage"
    echo "  - Cost monitoring dashboard"
    echo "  - Cost optimization script"
    exit 0
fi

# Create resources
TOPIC_ARN=$(create_sns_topic)
if [ $? -ne 0 ]; then
    print_error "Failed to create SNS topic"
    exit 1
fi

create_budget "$TOPIC_ARN"
create_billing_alarms "$TOPIC_ARN"
create_free_tier_alerts "$TOPIC_ARN"
create_cost_dashboard
create_cost_optimization_script

show_setup_summary "$TOPIC_ARN"