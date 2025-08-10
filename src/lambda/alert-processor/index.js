const AWS = require('aws-sdk');

// Initialize AWS services
const sns = new AWS.SNS();
const ses = new AWS.SES();
const cloudwatch = new AWS.CloudWatch();

/**
 * Lambda function to process and route alerts
 */
exports.handler = async (event, context) => {
  console.log('Alert processor triggered:', JSON.stringify(event, null, 2));
  
  try {
    // Process SNS messages
    for (const record of event.Records) {
      if (record.EventSource === 'aws:sns') {
        await processAlert(record.Sns);
      }
    }
    
    return {
      statusCode: 200,
      body: JSON.stringify({
        message: 'Alerts processed successfully',
        processedCount: event.Records.length
      })
    };
    
  } catch (error) {
    console.error('Error processing alerts:', error);
    
    // Send error metric
    await putMetric('AlertProcessingErrors', 1, 'Count');
    
    throw error;
  }
};

/**
 * Process individual alert
 */
async function processAlert(snsMessage) {
  const subject = snsMessage.Subject;
  const message = snsMessage.Message;
  
  console.log(`Processing alert: ${subject}`);
  
  try {
    // Parse the message if it's JSON
    let alertData;
    try {
      alertData = JSON.parse(message);
    } catch (e) {
      // If not JSON, treat as plain text
      alertData = {
        message: message,
        timestamp: new Date().toISOString(),
        severity: 'INFO'
      };
    }
    
    // Determine alert severity and routing
    const severity = determineSeverity(subject, alertData);
    const routingRules = getRoutingRules(severity, alertData);
    
    // Route alert based on severity and type
    await routeAlert(subject, alertData, routingRules);
    
    // Record metrics
    await putMetric('AlertsProcessed', 1, 'Count', [
      { Name: 'Severity', Value: severity }
    ]);
    
    console.log(`Alert processed successfully: ${subject}`);
    
  } catch (error) {
    console.error(`Error processing alert "${subject}":`, error);
    throw error;
  }
}

/**
 * Determine alert severity
 */
function determineSeverity(subject, alertData) {
  // Check for explicit severity in data
  if (alertData.severity) {
    return alertData.severity.toUpperCase();
  }
  
  // Determine severity from subject
  const subjectLower = subject.toLowerCase();
  
  if (subjectLower.includes('critical') || subjectLower.includes('down')) {
    return 'CRITICAL';
  } else if (subjectLower.includes('error') || subjectLower.includes('failed')) {
    return 'ERROR';
  } else if (subjectLower.includes('warning') || subjectLower.includes('high')) {
    return 'WARNING';
  } else {
    return 'INFO';
  }
}

/**
 * Get routing rules based on severity and alert type
 */
function getRoutingRules(severity, alertData) {
  const rules = {
    sendEmail: false,
    sendSlack: false,
    createTicket: false,
    escalate: false
  };
  
  switch (severity) {
    case 'CRITICAL':
      rules.sendEmail = true;
      rules.sendSlack = true;
      rules.createTicket = true;
      rules.escalate = true;
      break;
    case 'ERROR':
      rules.sendEmail = true;
      rules.sendSlack = true;
      rules.createTicket = true;
      break;
    case 'WARNING':
      rules.sendEmail = true;
      rules.sendSlack = true;
      break;
    case 'INFO':
      rules.sendSlack = true;
      break;
  }
  
  return rules;
}

/**
 * Route alert to appropriate channels
 */
async function routeAlert(subject, alertData, routingRules) {
  const promises = [];
  
  if (routingRules.sendEmail) {
    promises.push(sendEmailAlert(subject, alertData));
  }
  
  if (routingRules.sendSlack) {
    promises.push(sendSlackAlert(subject, alertData));
  }
  
  if (routingRules.createTicket) {
    promises.push(createTicket(subject, alertData));
  }
  
  if (routingRules.escalate) {
    promises.push(escalateAlert(subject, alertData));
  }
  
  await Promise.allSettled(promises);
}

/**
 * Send email alert using SES
 */
async function sendEmailAlert(subject, alertData) {
  const emailRecipients = process.env.ALERT_EMAIL_RECIPIENTS?.split(',') || [];
  
  if (emailRecipients.length === 0) {
    console.log('No email recipients configured, skipping email alert');
    return;
  }
  
  try {
    const emailBody = formatEmailBody(alertData);
    
    const params = {
      Source: process.env.ALERT_FROM_EMAIL || 'alerts@microservices-api.com',
      Destination: {
        ToAddresses: emailRecipients
      },
      Message: {
        Subject: {
          Data: `[${alertData.severity || 'ALERT'}] ${subject}`,
          Charset: 'UTF-8'
        },
        Body: {
          Html: {
            Data: emailBody,
            Charset: 'UTF-8'
          }
        }
      }
    };
    
    await ses.sendEmail(params).promise();
    console.log('Email alert sent successfully');
    
  } catch (error) {
    console.error('Failed to send email alert:', error);
  }
}

/**
 * Send Slack alert via webhook
 */
async function sendSlackAlert(subject, alertData) {
  const slackWebhookUrl = process.env.SLACK_WEBHOOK_URL;
  
  if (!slackWebhookUrl) {
    console.log('No Slack webhook URL configured, skipping Slack alert');
    return;
  }
  
  try {
    const slackMessage = formatSlackMessage(subject, alertData);
    
    const response = await fetch(slackWebhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(slackMessage)
    });
    
    if (response.ok) {
      console.log('Slack alert sent successfully');
    } else {
      console.error('Failed to send Slack alert:', response.statusText);
    }
    
  } catch (error) {
    console.error('Failed to send Slack alert:', error);
  }
}

/**
 * Create support ticket (placeholder implementation)
 */
async function createTicket(subject, alertData) {
  console.log('Creating support ticket for:', subject);
  
  // In a real implementation, this would integrate with a ticketing system
  // like Jira, ServiceNow, or PagerDuty
  
  const ticket = {
    title: subject,
    description: JSON.stringify(alertData, null, 2),
    severity: alertData.severity || 'MEDIUM',
    timestamp: new Date().toISOString()
  };
  
  console.log('Ticket created:', ticket);
}

/**
 * Escalate critical alerts
 */
async function escalateAlert(subject, alertData) {
  console.log('Escalating critical alert:', subject);
  
  // In a real implementation, this would:
  // - Page on-call engineers
  // - Send SMS alerts
  // - Create high-priority tickets
  // - Notify management
  
  const escalationData = {
    alert: subject,
    severity: 'CRITICAL',
    timestamp: new Date().toISOString(),
    escalationLevel: 1
  };
  
  console.log('Alert escalated:', escalationData);
}

/**
 * Format email body
 */
function formatEmailBody(alertData) {
  return `
    <html>
      <body>
        <h2>Alert Notification</h2>
        <table border="1" cellpadding="5" cellspacing="0">
          <tr><td><strong>Timestamp:</strong></td><td>${alertData.timestamp}</td></tr>
          <tr><td><strong>Severity:</strong></td><td>${alertData.severity}</td></tr>
          <tr><td><strong>Service:</strong></td><td>${alertData.service || 'microservices-api'}</td></tr>
          <tr><td><strong>Environment:</strong></td><td>${alertData.environment || 'unknown'}</td></tr>
          <tr><td><strong>Message:</strong></td><td>${alertData.message}</td></tr>
        </table>
        
        <h3>Alert Details</h3>
        <pre>${JSON.stringify(alertData, null, 2)}</pre>
        
        <p><em>This is an automated alert from the Microservices API monitoring system.</em></p>
      </body>
    </html>
  `;
}

/**
 * Format Slack message
 */
function formatSlackMessage(subject, alertData) {
  const severityColors = {
    CRITICAL: '#FF0000',
    ERROR: '#FF6600',
    WARNING: '#FFCC00',
    INFO: '#0099CC'
  };
  
  const color = severityColors[alertData.severity] || '#808080';
  
  return {
    text: `Alert: ${subject}`,
    attachments: [
      {
        color: color,
        fields: [
          {
            title: 'Severity',
            value: alertData.severity || 'INFO',
            short: true
          },
          {
            title: 'Service',
            value: alertData.service || 'microservices-api',
            short: true
          },
          {
            title: 'Environment',
            value: alertData.environment || 'unknown',
            short: true
          },
          {
            title: 'Timestamp',
            value: alertData.timestamp,
            short: true
          },
          {
            title: 'Message',
            value: alertData.message,
            short: false
          }
        ],
        footer: 'Microservices API Monitoring',
        ts: Math.floor(new Date(alertData.timestamp).getTime() / 1000)
      }
    ]
  };
}

/**
 * Put custom metric to CloudWatch
 */
async function putMetric(metricName, value, unit, dimensions = []) {
  try {
    const params = {
      Namespace: 'AWS/MicroservicesAPI/AlertProcessor',
      MetricData: [
        {
          MetricName: metricName,
          Value: value,
          Unit: unit,
          Timestamp: new Date(),
          Dimensions: [
            {
              Name: 'Environment',
              Value: process.env.NODE_ENV || 'development'
            },
            ...dimensions
          ]
        }
      ]
    };
    
    await cloudwatch.putMetricData(params).promise();
  } catch (error) {
    console.error('Failed to put metric:', error);
  }
}