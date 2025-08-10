#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const alertingService = require('../services/alertingService');
require('dotenv').config();

async function setupAlerting() {
  try {
    console.log('🚀 Setting up alerting infrastructure...');
    
    // Create SNS topic for alerts
    console.log('📧 Creating SNS topic...');
    const topicArn = await alertingService.createAlertTopic();
    console.log(`✅ SNS topic created: ${topicArn}`);
    
    // Subscribe email if provided
    const alertEmail = process.env.ALERT_EMAIL;
    if (alertEmail) {
      console.log(`📬 Subscribing email: ${alertEmail}`);
      await alertingService.subscribeEmail(topicArn, alertEmail);
      console.log('✅ Email subscription created (check your email to confirm)');
    } else {
      console.log('⚠️  No ALERT_EMAIL environment variable set, skipping email subscription');
    }
    
    // Load alarms configuration
    console.log('⏰ Creating CloudWatch alarms...');
    const alarmsPath = path.join(__dirname, '../config/alarms.json');
    const alarmsConfig = JSON.parse(fs.readFileSync(alarmsPath, 'utf8'));
    
    // Create alarms
    const results = await alertingService.createAlarms(alarmsConfig, topicArn);
    
    // Report results
    const successful = results.filter(r => r.status === 'created');
    const failed = results.filter(r => r.status === 'failed');
    
    console.log(`✅ Created ${successful.length} alarms successfully`);
    if (failed.length > 0) {
      console.log(`❌ Failed to create ${failed.length} alarms:`);
      failed.forEach(f => console.log(`   - ${f.alarmName}: ${f.message}`));
    }
    
    // Output configuration for environment variables
    console.log('\n📋 Add this to your environment variables:');
    console.log(`SNS_ALERT_TOPIC_ARN=${topicArn}`);
    
    // Start Free Tier monitoring
    console.log('📊 Starting Free Tier monitoring...');
    alertingService.startFreeTierMonitoring();
    console.log('✅ Free Tier monitoring started');
    
    console.log('\n🎉 Alerting setup complete!');
    
  } catch (error) {
    console.error('❌ Failed to setup alerting:', error);
    process.exit(1);
  }
}

async function testAlerting() {
  try {
    console.log('🧪 Testing alerting system...');
    
    await alertingService.sendAlert(
      'Test Alert',
      'This is a test alert to verify the alerting system is working correctly.',
      'INFO'
    );
    
    console.log('✅ Test alert sent successfully');
    
  } catch (error) {
    console.error('❌ Failed to send test alert:', error);
  }
}

async function checkAlarms() {
  try {
    console.log('🔍 Checking alarm states...');
    
    const alarmStates = await alertingService.getAlarmStates();
    
    console.log('\n📊 Current alarm states:');
    alarmStates.forEach(alarm => {
      const status = alarm.stateValue === 'OK' ? '✅' : 
                    alarm.stateValue === 'ALARM' ? '🚨' : '⚠️';
      console.log(`${status} ${alarm.alarmName}: ${alarm.stateValue}`);
      if (alarm.stateValue !== 'OK') {
        console.log(`   Reason: ${alarm.stateReason}`);
      }
    });
    
  } catch (error) {
    console.error('❌ Failed to check alarms:', error);
  }
}

async function checkFreeTier() {
  try {
    console.log('💰 Checking Free Tier usage...');
    
    const usage = await alertingService.checkFreeTierUsage();
    
    console.log('\n📊 Free Tier Usage Report:');
    console.log(`   Total API Requests: ${usage.totalRequests.toLocaleString()}`);
    console.log(`   Free Tier Limit: ${usage.freeTierLimit.toLocaleString()}`);
    console.log(`   Usage Percentage: ${usage.usagePercentage}%`);
    
    if (parseFloat(usage.usagePercentage) > 80) {
      console.log('⚠️  WARNING: Approaching Free Tier limit!');
    } else {
      console.log('✅ Free Tier usage is within safe limits');
    }
    
  } catch (error) {
    console.error('❌ Failed to check Free Tier usage:', error);
  }
}

// CLI interface
const command = process.argv[2];

switch (command) {
  case 'setup':
    setupAlerting();
    break;
  case 'test':
    testAlerting();
    break;
  case 'check-alarms':
    checkAlarms();
    break;
  case 'check-freetier':
    checkFreeTier();
    break;
  default:
    console.log('Usage: node setup-alerting.js <command>');
    console.log('Commands:');
    console.log('  setup         - Set up SNS topic and CloudWatch alarms');
    console.log('  test          - Send a test alert');
    console.log('  check-alarms  - Check current alarm states');
    console.log('  check-freetier - Check Free Tier usage');
    process.exit(1);
}

module.exports = {
  setupAlerting,
  testAlerting,
  checkAlarms,
  checkFreeTier
};