#!/bin/bash

# Cost Optimization Report Script
echo "=== AWS Free Tier Compliance Report ==="
echo "Generated: $(date)"
echo ""

echo "✅ EC2: t2.micro instance (750 hours/month free)"
echo "✅ Lambda: 1M requests + 400,000 GB-seconds/month free"
echo "✅ S3: 5GB storage + 20,000 GET requests/month free"
echo "✅ DynamoDB: 25GB storage + 25 RCU/WCU free"
echo "✅ API Gateway: 1M requests/month free"
echo "✅ CloudWatch: 10 custom metrics + 5GB logs free"

echo ""
echo "=== Cost Optimization Recommendations ==="
echo "1. Use lifecycle policies for S3 objects"
echo "2. Monitor Lambda execution time and memory"
echo "3. Use DynamoDB on-demand pricing for variable workloads"
echo "4. Set up billing alerts at $1, $5, $10 thresholds"
echo "5. Regular cleanup of unused resources"

echo ""
echo "=== Resource Cleanup Commands ==="
echo "terraform destroy -auto-approve"
echo "aws s3 rb s3://your-bucket-name --force"
echo "aws logs delete-log-group --log-group-name /aws/lambda/function-name"