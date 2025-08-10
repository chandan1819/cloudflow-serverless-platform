const express = require('express');
const router = express.Router();
const AWS = require('aws-sdk');
const { metricsService } = require('../services/metricsService');
const { loggingService } = require('../services/loggingService');

// Initialize AWS services
const cloudWatch = new AWS.CloudWatch();

/**
 * Create CloudWatch alarm
 * POST /api/monitoring/alarms
 */
router.post('/alarms', async (req, res) => {
    try {
        const {
            AlarmName,
            ComparisonOperator,
            EvaluationPeriods,
            MetricName,
            Namespace,
            Period,
            Statistic,
            Threshold,
            ActionsEnabled,
            AlarmActions,
            AlarmDescription
        } = req.body;

        // Validate required fields
        if (!AlarmName || !MetricName || !Threshold) {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'MISSING_REQUIRED_FIELDS',
                    message: 'AlarmName, MetricName, and Threshold are required'
                }
            });
        }

        const alarmParams = {
            AlarmName,
            ComparisonOperator: ComparisonOperator || 'GreaterThanThreshold',
            EvaluationPeriods: EvaluationPeriods || 2,
            MetricName,
            Namespace: Namespace || 'AWS/MicroservicesPlatform',
            Period: Period || 300,
            Statistic: Statistic || 'Average',
            Threshold,
            ActionsEnabled: ActionsEnabled !== undefined ? ActionsEnabled : true,
            AlarmActions: AlarmActions || [],
            AlarmDescription: AlarmDescription || `Alarm for ${MetricName}`
        };

        await cloudWatch.putMetricAlarm(alarmParams).promise();

        // Log alarm creation
        loggingService.info('CloudWatch alarm created', {
            alarmName: AlarmName,
            metricName: MetricName,
            threshold: Threshold
        });

        // Send metric for alarm creation
        await metricsService.putMetric('AlarmCreated', 1, 'Count', [
            { name: 'AlarmName', value: AlarmName }
        ]);

        res.status(201).json({
            success: true,
            data: {
                alarmName: AlarmName,
                status: 'created'
            }
        });

    } catch (error) {
        loggingService.error('Failed to create CloudWatch alarm', error);
        
        res.status(500).json({
            success: false,
            error: {
                code: 'ALARM_CREATION_FAILED',
                message: error.message
            }
        });
    }
});

/**
 * Publish custom metrics to CloudWatch
 * POST /api/monitoring/metrics
 */
router.post('/metrics', async (req, res) => {
    try {
        const { namespace, metrics } = req.body;

        if (!namespace || !metrics || !Array.isArray(metrics)) {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'INVALID_METRICS_DATA',
                    message: 'namespace and metrics array are required'
                }
            });
        }

        const metricData = metrics.map(metric => ({
            MetricName: metric.name,
            Value: metric.value,
            Unit: metric.unit || 'Count',
            Dimensions: metric.dimensions ? metric.dimensions.map(dim => ({
                Name: dim.name,
                Value: dim.value
            })) : [],
            Timestamp: new Date()
        }));

        const params = {
            Namespace: namespace,
            MetricData: metricData
        };

        await cloudWatch.putMetricData(params).promise();

        loggingService.info('Custom metrics published', {
            namespace,
            metricCount: metrics.length
        });

        res.status(200).json({
            success: true,
            data: {
                namespace,
                metricsPublished: metrics.length
            }
        });

    } catch (error) {
        loggingService.error('Failed to publish metrics', error);
        
        res.status(500).json({
            success: false,
            error: {
                code: 'METRICS_PUBLISH_FAILED',
                message: error.message
            }
        });
    }
});

/**
 * Get CloudWatch alarms status
 * GET /api/monitoring/alarms
 */
router.get('/alarms', async (req, res) => {
    try {
        const { AlarmNames } = req.query;
        
        const params = {};
        if (AlarmNames) {
            params.AlarmNames = AlarmNames.split(',');
        }

        const result = await cloudWatch.describeAlarms(params).promise();

        const alarms = result.MetricAlarms.map(alarm => ({
            name: alarm.AlarmName,
            state: alarm.StateValue,
            reason: alarm.StateReason,
            metricName: alarm.MetricName,
            threshold: alarm.Threshold,
            comparisonOperator: alarm.ComparisonOperator
        }));

        res.status(200).json({
            success: true,
            data: {
                alarms,
                count: alarms.length
            }
        });

    } catch (error) {
        loggingService.error('Failed to get alarms status', error);
        
        res.status(500).json({
            success: false,
            error: {
                code: 'ALARMS_FETCH_FAILED',
                message: error.message
            }
        });
    }
});

/**
 * Get system metrics
 * GET /api/monitoring/metrics
 */
router.get('/metrics', async (req, res) => {
    try {
        const { metricName, namespace, startTime, endTime } = req.query;

        if (!metricName || !namespace) {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'MISSING_PARAMETERS',
                    message: 'metricName and namespace are required'
                }
            });
        }

        const params = {
            MetricName: metricName,
            Namespace: namespace,
            StartTime: startTime ? new Date(startTime) : new Date(Date.now() - 3600000), // 1 hour ago
            EndTime: endTime ? new Date(endTime) : new Date(),
            Period: 300,
            Statistics: ['Average', 'Maximum', 'Minimum']
        };

        const result = await cloudWatch.getMetricStatistics(params).promise();

        const datapoints = result.Datapoints.map(point => ({
            timestamp: point.Timestamp,
            average: point.Average,
            maximum: point.Maximum,
            minimum: point.Minimum
        })).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

        res.status(200).json({
            success: true,
            data: {
                metricName,
                namespace,
                datapoints,
                count: datapoints.length
            }
        });

    } catch (error) {
        loggingService.error('Failed to get metric statistics', error);
        
        res.status(500).json({
            success: false,
            error: {
                code: 'METRICS_FETCH_FAILED',
                message: error.message
            }
        });
    }
});

module.exports = router;