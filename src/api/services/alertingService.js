const AWS = require('aws-sdk');
const loggingService = require('./loggingService');

class AlertingService {
  constructor() {
    this.cloudwatch = new AWS.CloudWatch({
      region: process.env.AWS_REGION || 'us-east-1'
    });
    
    this.sns = new AWS.SNS({
      region: process.env.AWS_REGION || 'us-east-1'
    });
    
    this.snsTopicArn = process.env.SNS_ALERT_TOPIC_ARN;
  }

  /**
   * Create CloudWatch alarms from configuration
   */
  async createAlarms(alarmsConfig, snsTopicArn) {
    const results = [];
    
    for (const alarmConfig of alarmsConfig.alarms) {
      try {
        // Replace template variables
        const alarmName = alarmConfig.AlarmName
          .replace('${environment}', process.env.NODE_ENV || 'development');
        
        const dimensions = alarmConfig.Dimensions.map(dim => ({
          Name: dim.Name,
          Value: dim.Value.replace('${environment}', process.env.NODE_ENV || 'development')
        }));
        
        const alarmActions = alarmConfig.AlarmActions.map(action =>
          action.replace('${sns_topic_arn}', snsTopicArn)
        );
        
        const params = {
          AlarmName: alarmName,
          AlarmDescription: alarmConfig.AlarmDescription,
          MetricName: alarmConfig.MetricName,
          Namespace: alarmConfig.Namespace,
          Statistic: alarmConfig.Statistic,
          Period: alarmConfig.Period,
          EvaluationPeriods: alarmConfig.EvaluationPeriods,
          Threshold: alarmConfig.Threshold,
          ComparisonOperator: alarmConfig.ComparisonOperator,
          Dimensions: dimensions,
          AlarmActions: alarmActions,
          TreatMissingData: alarmConfig.TreatMissingData || 'notBreaching'
        };
        
        await this.cloudwatch.putMetricAlarm(params).promise();
        
        results.push({
          alarmName: alarmName,
          status: 'created',
          message: 'Alarm created successfully'
        });
        
        loggingService.info('CloudWatch alarm created', {
          alarmName: alarmName,
          metricName: alarmConfig.MetricName,
          threshold: alarmConfig.Threshold
        });
        
      } catch (error) {
        results.push({
          alarmName: alarmConfig.AlarmName,
          status: 'failed',
          message: error.message
        });
        
        loggingService.logError(error, {
          operation: 'createAlarm',
          alarmName: alarmConfig.AlarmName
        });
      }
    }
    
    return results;
  }

  /**
   * Create SNS topic for alerts
   */
  async createAlertTopic(topicName = 'microservices-api-alerts') {
    try {
      const params = {
        Name: `${topicName}-${process.env.NODE_ENV || 'development'}`,
        DisplayName: `Microservices API Alerts (${process.env.NODE_ENV || 'development'})`,
        Tags: [
          {
            Key: 'Environment',
            Value: process.env.NODE_ENV || 'development'
          },
          {
            Key: 'Service',
            Value: 'microservices-api'
          }
        ]
      };
      
      const result = await this.sns.createTopic(params).promise();
      
      loggingService.info('SNS topic created', {
        topicArn: result.TopicArn,
        topicName: params.Name
      });
      
      return result.TopicArn;
      
    } catch (error) {
      loggingService.logError(error, { operation: 'createAlertTopic' });
      throw error;
    }
  }

  /**
   * Subscribe email to SNS topic
   */
  async subscribeEmail(topicArn, email) {
    try {
      const params = {
        TopicArn: topicArn,
        Protocol: 'email',
        Endpoint: email
      };
      
      const result = await this.sns.subscribe(params).promise();
      
      loggingService.info('Email subscription created', {
        topicArn: topicArn,
        email: email,
        subscriptionArn: result.SubscriptionArn
      });
      
      return result.SubscriptionArn;
      
    } catch (error) {
      loggingService.logError(error, { 
        operation: 'subscribeEmail',
        topicArn: topicArn,
        email: email
      });
      throw error;
    }
  }

  /**
   * Send custom alert
   */
  async sendAlert(subject, message, severity = 'INFO') {
    if (!this.snsTopicArn) {
      loggingService.warn('SNS topic ARN not configured, skipping alert');
      return;
    }
    
    try {
      const alertMessage = {
        timestamp: new Date().toISOString(),
        severity: severity,
        service: 'microservices-api',
        environment: process.env.NODE_ENV || 'development',
        subject: subject,
        message: message
      };
      
      const params = {
        TopicArn: this.snsTopicArn,
        Subject: `[${severity}] ${subject}`,
        Message: JSON.stringify(alertMessage, null, 2)
      };
      
      await this.sns.publish(params).promise();
      
      loggingService.info('Alert sent', {
        subject: subject,
        severity: severity,
        topicArn: this.snsTopicArn
      });
      
    } catch (error) {
      loggingService.logError(error, {
        operation: 'sendAlert',
        subject: subject,
        severity: severity
      });
    }
  }

  /**
   * Check Free Tier usage and send alerts
   */
  async checkFreeTierUsage() {
    try {
      // Get current month's API request count
      const endTime = new Date();
      const startTime = new Date(endTime.getFullYear(), endTime.getMonth(), 1);
      
      const params = {
        MetricName: 'ApiRequests',
        Namespace: 'AWS/MicroservicesAPI',
        StartTime: startTime,
        EndTime: endTime,
        Period: 86400, // Daily
        Statistics: ['Sum'],
        Dimensions: [
          {
            Name: 'Environment',
            Value: process.env.NODE_ENV || 'development'
          }
        ]
      };
      
      const result = await this.cloudwatch.getMetricStatistics(params).promise();
      
      const totalRequests = result.Datapoints.reduce((sum, point) => sum + point.Sum, 0);
      const freeTierLimit = 1000000; // 1M requests per month
      const usagePercentage = (totalRequests / freeTierLimit) * 100;
      
      loggingService.info('Free Tier usage check', {
        totalRequests: totalRequests,
        freeTierLimit: freeTierLimit,
        usagePercentage: usagePercentage.toFixed(2)
      });
      
      // Send alert if usage exceeds 80%
      if (usagePercentage > 80) {
        await this.sendAlert(
          'Free Tier Usage Alert',
          `API requests have reached ${usagePercentage.toFixed(2)}% of Free Tier limit (${totalRequests}/${freeTierLimit})`,
          'WARNING'
        );
      }
      
      return {
        totalRequests,
        freeTierLimit,
        usagePercentage: usagePercentage.toFixed(2)
      };
      
    } catch (error) {
      loggingService.logError(error, { operation: 'checkFreeTierUsage' });
      throw error;
    }
  }

  /**
   * Get alarm states
   */
  async getAlarmStates(alarmNames = []) {
    try {
      const params = alarmNames.length > 0 ? { AlarmNames: alarmNames } : {};
      const result = await this.cloudwatch.describeAlarms(params).promise();
      
      return result.MetricAlarms.map(alarm => ({
        alarmName: alarm.AlarmName,
        stateValue: alarm.StateValue,
        stateReason: alarm.StateReason,
        stateUpdatedTimestamp: alarm.StateUpdatedTimestamp
      }));
      
    } catch (error) {
      loggingService.logError(error, { operation: 'getAlarmStates' });
      throw error;
    }
  }

  /**
   * Start periodic Free Tier monitoring
   */
  startFreeTierMonitoring(intervalHours = 6) {
    const intervalMs = intervalHours * 60 * 60 * 1000;
    
    setInterval(async () => {
      try {
        await this.checkFreeTierUsage();
      } catch (error) {
        loggingService.logError(error, { operation: 'periodicFreeTierCheck' });
      }
    }, intervalMs);
    
    loggingService.info('Free Tier monitoring started', {
      intervalHours: intervalHours
    });
  }
}

module.exports = new AlertingService();