const AWS = require('aws-sdk');
const config = require('../config/config');

// Initialize CloudWatch client
const cloudwatch = new AWS.CloudWatch({
  region: process.env.AWS_REGION || 'us-east-1'
});

class MetricsService {
  constructor() {
    this.namespace = 'AWS/MicroservicesAPI';
    this.defaultDimensions = [
      {
        Name: 'Environment',
        Value: process.env.NODE_ENV || 'development'
      },
      {
        Name: 'InstanceId',
        Value: process.env.INSTANCE_ID || 'local'
      }
    ];
  }

  /**
   * Put a custom metric to CloudWatch
   * @param {string} metricName - Name of the metric
   * @param {number} value - Metric value
   * @param {string} unit - Metric unit (Count, Seconds, Bytes, etc.)
   * @param {Array} dimensions - Additional dimensions
   */
  async putMetric(metricName, value, unit = 'Count', dimensions = []) {
    try {
      const params = {
        Namespace: this.namespace,
        MetricData: [
          {
            MetricName: metricName,
            Value: value,
            Unit: unit,
            Timestamp: new Date(),
            Dimensions: [...this.defaultDimensions, ...dimensions]
          }
        ]
      };

      if (process.env.NODE_ENV === 'production') {
        await cloudwatch.putMetricData(params).promise();
      } else {
        console.log('Metric (dev mode):', JSON.stringify(params, null, 2));
      }
    } catch (error) {
      console.error('Failed to put metric:', error);
    }
  }

  /**
   * Record API request metrics
   */
  async recordApiRequest(method, endpoint, statusCode, responseTime) {
    const dimensions = [
      { Name: 'Method', Value: method },
      { Name: 'Endpoint', Value: endpoint },
      { Name: 'StatusCode', Value: statusCode.toString() }
    ];

    // Record request count
    await this.putMetric('ApiRequests', 1, 'Count', dimensions);

    // Record response time
    await this.putMetric('ApiResponseTime', responseTime, 'Milliseconds', dimensions);

    // Record error rate
    if (statusCode >= 400) {
      await this.putMetric('ApiErrors', 1, 'Count', dimensions);
    }
  }

  /**
   * Record file upload metrics
   */
  async recordFileUpload(fileSize, contentType, success = true) {
    const dimensions = [
      { Name: 'ContentType', Value: contentType },
      { Name: 'Success', Value: success.toString() }
    ];

    await this.putMetric('FileUploads', 1, 'Count', dimensions);
    await this.putMetric('FileUploadSize', fileSize, 'Bytes', dimensions);
  }

  /**
   * Record file processing metrics
   */
  async recordFileProcessing(processingTime, success = true, fileType = 'unknown') {
    const dimensions = [
      { Name: 'FileType', Value: fileType },
      { Name: 'Success', Value: success.toString() }
    ];

    await this.putMetric('FileProcessingRequests', 1, 'Count', dimensions);
    await this.putMetric('FileProcessingTime', processingTime, 'Milliseconds', dimensions);
  }

  /**
   * Record database operation metrics
   */
  async recordDatabaseOperation(operation, table, duration, success = true) {
    const dimensions = [
      { Name: 'Operation', Value: operation },
      { Name: 'Table', Value: table },
      { Name: 'Success', Value: success.toString() }
    ];

    await this.putMetric('DatabaseOperations', 1, 'Count', dimensions);
    await this.putMetric('DatabaseOperationTime', duration, 'Milliseconds', dimensions);
  }

  /**
   * Record memory usage
   */
  async recordMemoryUsage() {
    const memUsage = process.memoryUsage();
    
    await this.putMetric('MemoryUsageHeapUsed', memUsage.heapUsed, 'Bytes');
    await this.putMetric('MemoryUsageHeapTotal', memUsage.heapTotal, 'Bytes');
    await this.putMetric('MemoryUsageRSS', memUsage.rss, 'Bytes');
  }

  /**
   * Record custom business metrics
   */
  async recordBusinessMetric(metricName, value, unit = 'Count', tags = {}) {
    const dimensions = Object.entries(tags).map(([key, value]) => ({
      Name: key,
      Value: value.toString()
    }));

    await this.putMetric(metricName, value, unit, dimensions);
  }

  /**
   * Start periodic system metrics collection
   */
  startSystemMetricsCollection(intervalMs = 60000) {
    setInterval(async () => {
      try {
        await this.recordMemoryUsage();
        
        // Record CPU usage if available
        if (process.cpuUsage) {
          const cpuUsage = process.cpuUsage();
          await this.putMetric('CPUUsageUser', cpuUsage.user / 1000, 'Milliseconds');
          await this.putMetric('CPUUsageSystem', cpuUsage.system / 1000, 'Milliseconds');
        }
      } catch (error) {
        console.error('Failed to collect system metrics:', error);
      }
    }, intervalMs);
  }
}

module.exports = new MetricsService();