#!/usr/bin/env node

const AWS = require('aws-sdk');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

// Configure AWS SDK
const cloudwatch = new AWS.CloudWatch({
  region: process.env.AWS_REGION || 'us-east-1'
});

async function setupDashboard() {
  try {
    console.log('Setting up CloudWatch dashboard...');
    
    // Read dashboard configuration
    const dashboardPath = path.join(__dirname, '../config/dashboard.json');
    const dashboardTemplate = fs.readFileSync(dashboardPath, 'utf8');
    
    // Replace template variables
    const dashboardBody = dashboardTemplate
      .replace(/\${environment}/g, process.env.NODE_ENV || 'development')
      .replace(/\${aws_region}/g, process.env.AWS_REGION || 'us-east-1');
    
    const dashboardName = `MicroservicesAPI-${process.env.NODE_ENV || 'development'}`;
    
    const params = {
      DashboardName: dashboardName,
      DashboardBody: dashboardBody
    };
    
    await cloudwatch.putDashboard(params).promise();
    
    console.log(`✅ Dashboard '${dashboardName}' created successfully`);
    console.log(`🔗 View at: https://${process.env.AWS_REGION || 'us-east-1'}.console.aws.amazon.com/cloudwatch/home?region=${process.env.AWS_REGION || 'us-east-1'}#dashboards:name=${dashboardName}`);
    
  } catch (error) {
    console.error('❌ Failed to create dashboard:', error);
    process.exit(1);
  }
}

// Create log groups if they don't exist
async function createLogGroups() {
  const logs = new AWS.CloudWatchLogs({
    region: process.env.AWS_REGION || 'us-east-1'
  });
  
  const logGroupName = process.env.CLOUDWATCH_LOG_GROUP || '/aws/ec2/microservices-api';
  
  try {
    await logs.createLogGroup({
      logGroupName: logGroupName,
      tags: {
        Environment: process.env.NODE_ENV || 'development',
        Service: 'microservices-api'
      }
    }).promise();
    
    // Set retention policy
    await logs.putRetentionPolicy({
      logGroupName: logGroupName,
      retentionInDays: 7
    }).promise();
    
    console.log(`✅ Log group '${logGroupName}' created with 7-day retention`);
    
  } catch (error) {
    if (error.code === 'ResourceAlreadyExistsException') {
      console.log(`ℹ️  Log group '${logGroupName}' already exists`);
    } else {
      console.error('❌ Failed to create log group:', error);
    }
  }
}

async function main() {
  console.log('🚀 Setting up monitoring infrastructure...');
  
  await createLogGroups();
  await setupDashboard();
  
  console.log('✅ Monitoring setup complete!');
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = { setupDashboard, createLogGroups };