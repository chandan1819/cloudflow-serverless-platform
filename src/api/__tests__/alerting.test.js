// Mock AWS SDK before requiring alertingService
jest.mock('aws-sdk', () => {
  const mockCloudWatch = {
    putMetricAlarm: jest.fn().mockReturnValue({
      promise: jest.fn().mockResolvedValue({})
    }),
    getMetricStatistics: jest.fn().mockReturnValue({
      promise: jest.fn().mockResolvedValue({
        Datapoints: [
          { Sum: 50000, Timestamp: new Date() },
          { Sum: 75000, Timestamp: new Date() }
        ]
      })
    }),
    describeAlarms: jest.fn().mockReturnValue({
      promise: jest.fn().mockResolvedValue({
        MetricAlarms: [
          {
            AlarmName: 'test-alarm',
            StateValue: 'OK',
            StateReason: 'Threshold not breached',
            StateUpdatedTimestamp: new Date()
          }
        ]
      })
    })
  };

  const mockSNS = {
    createTopic: jest.fn().mockReturnValue({
      promise: jest.fn().mockResolvedValue({
        TopicArn: 'arn:aws:sns:us-east-1:123456789012:test-topic'
      })
    }),
    subscribe: jest.fn().mockReturnValue({
      promise: jest.fn().mockResolvedValue({
        SubscriptionArn: 'arn:aws:sns:us-east-1:123456789012:test-topic:subscription-id'
      })
    }),
    publish: jest.fn().mockReturnValue({
      promise: jest.fn().mockResolvedValue({
        MessageId: 'test-message-id'
      })
    })
  };

  return {
    CloudWatch: jest.fn(() => mockCloudWatch),
    SNS: jest.fn(() => mockSNS),
    __mockCloudWatch: mockCloudWatch,
    __mockSNS: mockSNS
  };
});

const alertingService = require('../services/alertingService');
const AWS = require('aws-sdk');

describe('AlertingService', () => {
  let mockCloudWatch;
  let mockSNS;

  beforeEach(() => {
    // Get the mock instances
    mockCloudWatch = AWS.__mockCloudWatch;
    mockSNS = AWS.__mockSNS;

    // Reset environment variables
    process.env.NODE_ENV = 'test';
    process.env.AWS_REGION = 'us-east-1';
    delete process.env.SNS_ALERT_TOPIC_ARN;
    
    // Reset the alerting service SNS topic ARN
    alertingService.snsTopicArn = null;
    
    // Reset mock call counts
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createAlertTopic', () => {
    it('should create SNS topic successfully', async () => {
      const topicArn = await alertingService.createAlertTopic('test-alerts');

      expect(mockSNS.createTopic).toHaveBeenCalledWith({
        Name: 'test-alerts-test',
        DisplayName: 'Microservices API Alerts (test)',
        Tags: [
          { Key: 'Environment', Value: 'test' },
          { Key: 'Service', Value: 'microservices-api' }
        ]
      });

      expect(topicArn).toBe('arn:aws:sns:us-east-1:123456789012:test-topic');
    });

    it('should handle topic creation errors', async () => {
      mockSNS.createTopic.mockReturnValue({
        promise: jest.fn().mockRejectedValue(new Error('Topic creation failed'))
      });

      await expect(alertingService.createAlertTopic()).rejects.toThrow('Topic creation failed');
    });
  });

  describe('subscribeEmail', () => {
    it('should subscribe email to SNS topic', async () => {
      const topicArn = 'arn:aws:sns:us-east-1:123456789012:test-topic';
      const email = 'test@example.com';

      const subscriptionArn = await alertingService.subscribeEmail(topicArn, email);

      expect(mockSNS.subscribe).toHaveBeenCalledWith({
        TopicArn: topicArn,
        Protocol: 'email',
        Endpoint: email
      });

      expect(subscriptionArn).toBe('arn:aws:sns:us-east-1:123456789012:test-topic:subscription-id');
    });

    it('should handle subscription errors', async () => {
      mockSNS.subscribe.mockReturnValue({
        promise: jest.fn().mockRejectedValue(new Error('Subscription failed'))
      });

      await expect(alertingService.subscribeEmail('topic-arn', 'test@example.com'))
        .rejects.toThrow('Subscription failed');
    });
  });

  describe('createAlarms', () => {
    it('should create CloudWatch alarms from configuration', async () => {
      const alarmsConfig = {
        alarms: [
          {
            AlarmName: 'test-alarm-${environment}',
            AlarmDescription: 'Test alarm',
            MetricName: 'TestMetric',
            Namespace: 'AWS/Test',
            Statistic: 'Average',
            Period: 300,
            EvaluationPeriods: 2,
            Threshold: 80,
            ComparisonOperator: 'GreaterThanThreshold',
            Dimensions: [
              { Name: 'Environment', Value: '${environment}' }
            ],
            AlarmActions: ['${sns_topic_arn}'],
            TreatMissingData: 'notBreaching'
          }
        ]
      };

      const snsTopicArn = 'arn:aws:sns:us-east-1:123456789012:alerts';
      const results = await alertingService.createAlarms(alarmsConfig, snsTopicArn);

      expect(mockCloudWatch.putMetricAlarm).toHaveBeenCalledWith({
        AlarmName: 'test-alarm-test',
        AlarmDescription: 'Test alarm',
        MetricName: 'TestMetric',
        Namespace: 'AWS/Test',
        Statistic: 'Average',
        Period: 300,
        EvaluationPeriods: 2,
        Threshold: 80,
        ComparisonOperator: 'GreaterThanThreshold',
        Dimensions: [
          { Name: 'Environment', Value: 'test' }
        ],
        AlarmActions: [snsTopicArn],
        TreatMissingData: 'notBreaching'
      });

      expect(results).toHaveLength(1);
      expect(results[0]).toEqual({
        alarmName: 'test-alarm-test',
        status: 'created',
        message: 'Alarm created successfully'
      });
    });

    it('should handle alarm creation errors', async () => {
      mockCloudWatch.putMetricAlarm.mockReturnValue({
        promise: jest.fn().mockRejectedValue(new Error('Alarm creation failed'))
      });

      const alarmsConfig = {
        alarms: [
          {
            AlarmName: 'test-alarm-${environment}',
            AlarmDescription: 'Test alarm',
            MetricName: 'TestMetric',
            Namespace: 'AWS/Test',
            Statistic: 'Average',
            Period: 300,
            EvaluationPeriods: 2,
            Threshold: 80,
            ComparisonOperator: 'GreaterThanThreshold',
            Dimensions: [],
            AlarmActions: ['${sns_topic_arn}']
          }
        ]
      };

      const results = await alertingService.createAlarms(alarmsConfig, 'topic-arn');

      expect(results).toHaveLength(1);
      expect(results[0]).toEqual({
        alarmName: 'test-alarm-${environment}',
        status: 'failed',
        message: 'Alarm creation failed'
      });
    });
  });

  describe('sendAlert', () => {
    it('should send alert when SNS topic is configured', async () => {
      // Set the SNS topic ARN directly on the service instance
      alertingService.snsTopicArn = 'arn:aws:sns:us-east-1:123456789012:alerts';

      await alertingService.sendAlert('Test Alert', 'This is a test message', 'WARNING');

      expect(mockSNS.publish).toHaveBeenCalledWith({
        TopicArn: 'arn:aws:sns:us-east-1:123456789012:alerts',
        Subject: '[WARNING] Test Alert',
        Message: expect.stringContaining('"severity": "WARNING"')
      });
    });

    it('should skip sending alert when SNS topic is not configured', async () => {
      await alertingService.sendAlert('Test Alert', 'This is a test message');

      expect(mockSNS.publish).not.toHaveBeenCalled();
    });

    it('should handle alert sending errors gracefully', async () => {
      alertingService.snsTopicArn = 'arn:aws:sns:us-east-1:123456789012:alerts';
      mockSNS.publish.mockReturnValue({
        promise: jest.fn().mockRejectedValue(new Error('Publish failed'))
      });

      // Should not throw error
      await expect(alertingService.sendAlert('Test Alert', 'Test message')).resolves.toBeUndefined();
    });
  });

  describe('checkFreeTierUsage', () => {
    it('should check Free Tier usage and return statistics', async () => {
      const usage = await alertingService.checkFreeTierUsage();

      expect(mockCloudWatch.getMetricStatistics).toHaveBeenCalledWith({
        MetricName: 'ApiRequests',
        Namespace: 'AWS/MicroservicesAPI',
        StartTime: expect.any(Date),
        EndTime: expect.any(Date),
        Period: 86400,
        Statistics: ['Sum'],
        Dimensions: [
          { Name: 'Environment', Value: 'test' }
        ]
      });

      expect(usage).toEqual({
        totalRequests: 125000,
        freeTierLimit: 1000000,
        usagePercentage: '12.50'
      });
    });

    it('should send alert when usage exceeds 80%', async () => {
      // Set the SNS topic ARN directly on the service instance
      alertingService.snsTopicArn = 'arn:aws:sns:us-east-1:123456789012:alerts';
      
      mockCloudWatch.getMetricStatistics.mockReturnValue({
        promise: jest.fn().mockResolvedValue({
          Datapoints: [
            { Sum: 850000, Timestamp: new Date() }
          ]
        })
      });

      await alertingService.checkFreeTierUsage();

      expect(mockSNS.publish).toHaveBeenCalledWith({
        TopicArn: 'arn:aws:sns:us-east-1:123456789012:alerts',
        Subject: '[WARNING] Free Tier Usage Alert',
        Message: expect.stringContaining('85.00% of Free Tier limit')
      });
    });

    it('should handle metric retrieval errors', async () => {
      mockCloudWatch.getMetricStatistics.mockReturnValue({
        promise: jest.fn().mockRejectedValue(new Error('Metrics unavailable'))
      });

      await expect(alertingService.checkFreeTierUsage()).rejects.toThrow('Metrics unavailable');
    });
  });

  describe('getAlarmStates', () => {
    it('should retrieve alarm states', async () => {
      const alarmStates = await alertingService.getAlarmStates();

      expect(mockCloudWatch.describeAlarms).toHaveBeenCalledWith({});
      expect(alarmStates).toEqual([
        {
          alarmName: 'test-alarm',
          stateValue: 'OK',
          stateReason: 'Threshold not breached',
          stateUpdatedTimestamp: expect.any(Date)
        }
      ]);
    });

    it('should retrieve specific alarm states when names provided', async () => {
      const alarmNames = ['alarm1', 'alarm2'];
      await alertingService.getAlarmStates(alarmNames);

      expect(mockCloudWatch.describeAlarms).toHaveBeenCalledWith({
        AlarmNames: alarmNames
      });
    });

    it('should handle alarm state retrieval errors', async () => {
      mockCloudWatch.describeAlarms.mockReturnValue({
        promise: jest.fn().mockRejectedValue(new Error('Access denied'))
      });

      await expect(alertingService.getAlarmStates()).rejects.toThrow('Access denied');
    });
  });

  describe('startFreeTierMonitoring', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should start periodic Free Tier monitoring', () => {
      const checkFreeTierUsageSpy = jest.spyOn(alertingService, 'checkFreeTierUsage')
        .mockResolvedValue({});

      alertingService.startFreeTierMonitoring(1); // 1 hour interval

      // Fast-forward time
      jest.advanceTimersByTime(60 * 60 * 1000); // 1 hour

      expect(checkFreeTierUsageSpy).toHaveBeenCalled();

      checkFreeTierUsageSpy.mockRestore();
    });
  });
});