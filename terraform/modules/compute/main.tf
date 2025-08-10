# Compute Module - Main Configuration
# This module creates EC2 instances and related resources

# Data source to get the latest Amazon Linux 2 AMI
data "aws_ami" "amazon_linux" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["amzn2-ami-hvm-*-x86_64-gp2"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

# User data script for application deployment
locals {
  user_data = base64encode(templatefile("${path.module}/user_data.sh", {
    project_name           = var.project_name
    environment           = var.environment
    application_s3_bucket = var.application_s3_bucket
    s3_bucket_name        = var.s3_bucket_name
    dynamo_table_name     = var.dynamo_table_name
    aws_region            = var.aws_region
  }))
}

# Elastic IP for the EC2 instance
resource "aws_eip" "ec2_eip" {
  domain = "vpc"
  
  tags = {
    Name        = "${var.project_name}-${var.environment}-ec2-eip"
    Environment = var.environment
    Project     = var.project_name
  }
}

# EC2 Instance
resource "aws_instance" "main" {
  ami                    = data.aws_ami.amazon_linux.id
  instance_type          = "t2.micro"
  key_name              = var.key_pair_name
  vpc_security_group_ids = [var.security_group_id]
  subnet_id             = var.public_subnet_id
  iam_instance_profile  = var.instance_profile_name
  
  user_data = local.user_data
  
  # Enable detailed monitoring (Free Tier includes basic monitoring)
  monitoring = false
  
  # EBS optimization (not available for t2.micro)
  ebs_optimized = false
  
  # Root block device configuration
  root_block_device {
    volume_type           = "gp2"
    volume_size           = 8
    delete_on_termination = true
    encrypted             = true
    
    tags = {
      Name        = "${var.project_name}-${var.environment}-ec2-root-volume"
      Environment = var.environment
      Project     = var.project_name
    }
  }
  
  tags = {
    Name        = "${var.project_name}-${var.environment}-ec2-instance"
    Environment = var.environment
    Project     = var.project_name
    Type        = "web-server"
  }
  
  # Ensure the instance is created after the security group
  depends_on = [var.security_group_id]
}

# Associate Elastic IP with EC2 instance
resource "aws_eip_association" "ec2_eip_assoc" {
  instance_id   = aws_instance.main.id
  allocation_id = aws_eip.ec2_eip.id
}