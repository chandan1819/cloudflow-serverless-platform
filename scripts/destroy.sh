#!/bin/bash

# AWS Microservices Platform Destruction Script
# This script safely destroys all AWS resources to avoid charges

set -e

# Configuration
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$PROJECT_ROOT/backups"
TIMESTAMP=$(date +%Y%m%d-%H%M%S)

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

# Function to backup important data
backup_data() {
    print_status "Creating backup of important data..."
    
    mkdir -p "$BACKUP_DIR"
    
    # Backup Terraform state
    if [ -f "$PROJECT_ROOT/terraform/terraform.tfstate" ]; then
        cp "$PROJECT_ROOT/terraform/terraform.tfstate" "$BACKUP_DIR/terraform.tfstate.$TIMESTAMP"
        print_success "Terraform state backed up"
    fi
    
    # Get current outputs for backup
    cd "$PROJECT_ROOT/terraform"
    if terraform output > "$BACKUP_DIR/terraform-outputs.$TIMESTAMP.txt" 2>/dev/null; then
        print_success "Terraform outputs backed up"
    fi
    
    # Backup DynamoDB data if table exists
    TABLE_NAME=$(terraform output -raw dynamodb_table_name 2>/dev/null || echo "")
    if [ -n "$TABLE_NAME" ]; then
        print_status "Backing up DynamoDB data..."
        aws dynamodb create-backup \
            --table-name "$TABLE_NAME" \
            --backup-name "pre-destroy-backup-$TIMESTAMP" \
            2>/dev/null || print_warning "Could not create DynamoDB backup"
    fi
    
    # List S3 objects for reference
    BUCKET_NAME=$(terraform output -raw s3_bucket_name 2>/dev/null || echo "")
    if [ -n "$BUCKET_NAME" ]; then
        print_status "Listing S3 objects for reference..."
        aws s3 ls "s3://$BUCKET_NAME" --recursive > "$BACKUP_DIR/s3-objects.$TIMESTAMP.txt" 2>/dev/null || true
    fi
}

# Function to check for resources that might incur charges
check_billable_resources() {
    print_status "Checking for potentially billable resources..."
    
    cd "$PROJECT_ROOT/terraform"
    
    # Check for NAT Gateways
    if terraform state list | grep -q "aws_nat_gateway"; then
        print_warning "NAT Gateway found - this may incur charges"
    fi
    
    # Check for Elastic IPs
    if terraform state list | grep -q "aws_eip"; then
        print_warning "Elastic IP found - ensure it's associated to avoid charges"
    fi
    
    # Check for running EC2 instances
    INSTANCE_ID=$(terraform output -raw ec2_instance_id 2>/dev/null || echo "")
    if [ -n "$INSTANCE_ID" ]; then
        INSTANCE_STATE=$(aws ec2 describe-instances --instance-ids "$INSTANCE_ID" --query 'Reservations[0].Instances[0].State.Name' --output text 2>/dev/null || echo "unknown")
        if [ "$INSTANCE_STATE" = "running" ]; then
            print_warning "EC2 instance is running - this incurs charges"
        fi
    fi
}

# Function to empty S3 buckets before destruction
empty_s3_buckets() {
    print_status "Emptying S3 buckets before destruction..."
    
    cd "$PROJECT_ROOT/terraform"
    BUCKET_NAME=$(terraform output -raw s3_bucket_name 2>/dev/null || echo "")
    
    if [ -n "$BUCKET_NAME" ]; then
        print_status "Emptying S3 bucket: $BUCKET_NAME"
        
        # Delete all object versions
        aws s3api list-object-versions --bucket "$BUCKET_NAME" --query 'Versions[].{Key:Key,VersionId:VersionId}' --output text | while read key version; do
            if [ -n "$key" ] && [ -n "$version" ]; then
                aws s3api delete-object --bucket "$BUCKET_NAME" --key "$key" --version-id "$version" 2>/dev/null || true
            fi
        done
        
        # Delete all delete markers
        aws s3api list-object-versions --bucket "$BUCKET_NAME" --query 'DeleteMarkers[].{Key:Key,VersionId:VersionId}' --output text | while read key version; do
            if [ -n "$key" ] && [ -n "$version" ]; then
                aws s3api delete-object --bucket "$BUCKET_NAME" --key "$key" --version-id "$version" 2>/dev/null || true
            fi
        done
        
        print_success "S3 bucket emptied"
    fi
}

# Function to verify complete destruction
verify_destruction() {
    print_status "Verifying complete resource destruction..."
    
    cd "$PROJECT_ROOT/terraform"
    
    # Check if any resources remain in state
    REMAINING_RESOURCES=$(terraform state list 2>/dev/null | wc -l)
    if [ "$REMAINING_RESOURCES" -gt 0 ]; then
        print_warning "$REMAINING_RESOURCES resources remain in Terraform state"
        terraform state list
    else
        print_success "All resources removed from Terraform state"
    fi
    
    # Check for orphaned AWS resources
    print_status "Checking for orphaned AWS resources..."
    
    # Check EC2 instances
    INSTANCES=$(aws ec2 describe-instances --filters "Name=tag:Project,Values=aws-microservices*" --query 'Reservations[].Instances[?State.Name!=`terminated`].InstanceId' --output text 2>/dev/null || echo "")
    if [ -n "$INSTANCES" ]; then
        print_warning "Orphaned EC2 instances found: $INSTANCES"
    fi
    
    # Check S3 buckets
    BUCKETS=$(aws s3 ls | grep "aws-microservices" | awk '{print $3}' || echo "")
    if [ -n "$BUCKETS" ]; then
        print_warning "Orphaned S3 buckets found: $BUCKETS"
    fi
    
    # Check Lambda functions
    FUNCTIONS=$(aws lambda list-functions --query 'Functions[?starts_with(FunctionName, `aws-microservices`)].FunctionName' --output text 2>/dev/null || echo "")
    if [ -n "$FUNCTIONS" ]; then
        print_warning "Orphaned Lambda functions found: $FUNCTIONS"
    fi
}

# Main execution
echo "🗑️  Starting AWS Microservices Platform destruction..."

# Check prerequisites
if ! command -v terraform &> /dev/null; then
    print_error "Terraform is not installed"
    exit 1
fi

if ! command -v aws &> /dev/null; then
    print_error "AWS CLI is not installed"
    exit 1
fi

if ! aws sts get-caller-identity &> /dev/null; then
    print_error "AWS credentials not configured"
    exit 1
fi

# Warning message
echo ""
print_warning "⚠️  WARNING: This will destroy ALL AWS resources created by this project!"
print_warning "   This action cannot be undone."
print_warning "   All data will be permanently lost."
echo ""

# Show current resources
cd "$PROJECT_ROOT/terraform"
if [ -f "terraform.tfstate" ]; then
    RESOURCE_COUNT=$(terraform state list 2>/dev/null | wc -l)
    print_status "Current resources in state: $RESOURCE_COUNT"
    
    if [ "$RESOURCE_COUNT" -gt 0 ]; then
        echo ""
        print_status "Resources to be destroyed:"
        terraform state list | sed 's/^/  - /'
        echo ""
    fi
fi

read -p "Do you want to create a backup before destruction? (y/n): " backup_confirm
if [[ $backup_confirm =~ ^[Yy]$ ]]; then
    backup_data
fi

echo ""
read -p "Are you sure you want to continue with destruction? (yes/no): " confirm

if [[ $confirm != "yes" ]]; then
    print_error "Destruction cancelled"
    exit 0
fi

# Check for billable resources
check_billable_resources

# Empty S3 buckets first
empty_s3_buckets

# Show what will be destroyed
print_status "Planning destruction..."
if ! terraform plan -destroy -out=destroy.tfplan; then
    print_error "Failed to create destruction plan"
    exit 1
fi

echo ""
read -p "Proceed with destruction? (yes/no): " final_confirm

if [[ $final_confirm != "yes" ]]; then
    print_error "Destruction cancelled"
    rm -f destroy.tfplan
    exit 0
fi

# Destroy infrastructure
print_status "Destroying infrastructure..."
if terraform apply destroy.tfplan; then
    print_success "Infrastructure destroyed successfully"
else
    print_error "Some resources may not have been destroyed"
    print_status "You may need to manually clean up remaining resources"
fi

# Clean up plan file
rm -f destroy.tfplan

# Verify destruction
verify_destruction

# Final cost check reminder
echo ""
print_success "✅ Destruction process completed!"
print_status "💰 Recommendations to avoid charges:"
echo "  1. Check AWS Billing Console for any remaining charges"
echo "  2. Verify no orphaned resources in AWS Console"
echo "  3. Check for any manual resources created outside Terraform"
echo "  4. Monitor your AWS bill for the next few days"

if [ -d "$BACKUP_DIR" ]; then
    echo ""
    print_status "📁 Backups saved to: $BACKUP_DIR"
fi

echo ""
print_success "🎉 AWS Microservices Platform destruction completed!"