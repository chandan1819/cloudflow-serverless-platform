const AWS = require('aws-sdk');
const https = require('https');
const { v4: uuidv4 } = require('uuid');

// Initialize AWS clients
const dynamodb = new AWS.DynamoDB.DocumentClient();
const sns = new AWS.SNS();

// Environment variables
const DYNAMODB_TABLE = process.env.DYNAMODB_TABLE_NAME;
const SNS_TOPIC_ARN = process.env.SNS_TOPIC_ARN || '';

exports.handler = async (event, context) => {
    console.log('Received event:', JSON.stringify(event, null, 2));
    
    try {
        // Handle DynamoDB stream event
        if (event.Records && event.Records[0].eventSource === 'aws:dynamodb') {
            return await handleDynamoDBStream(event);
        }
        
        // Handle SNS event
        if (event.Records && event.Records[0].EventSource === 'aws:sns') {
            return await handleSNSEvent(event);
        }
        
        // Handle API Gateway event
        if (event.httpMethod) {
            return await handleApiGatewayEvent(event, context);
        }
        
        return {
            statusCode: 400,
            body: JSON.stringify({
                error: 'Unsupported event type',
                message: 'This function handles DynamoDB streams, SNS events, and API Gateway requests'
            })
        };
        
    } catch (error) {
        console.error('Error processing event:', error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                error: 'Internal server error',
                message: error.message
            })
        };
    }
};

async function handleDynamoDBStream(event) {
    const results = [];
    
    for (const record of event.Records) {
        const eventName = record.eventName;
        
        if (eventName === 'INSERT' || eventName === 'MODIFY') {
            try {
                // Extract file metadata from the record
                if (record.dynamodb.NewImage) {
                    const newImage = record.dynamodb.NewImage;
                    const fileId = newImage.file_id ? newImage.file_id.S : '';
                    const processingStatus = newImage.processing_status ? newImage.processing_status.S : '';
                    const filename = newImage.filename ? newImage.filename.S : '';
                    
                    // Send notification based on processing status
                    if (processingStatus === 'completed' || processingStatus === 'failed') {
                        const result = await sendProcessingNotification(fileId, filename, processingStatus);
                        results.push(result);
                    }
                }
                
            } catch (error) {
                console.error('Error processing DynamoDB record:', error);
                results.push({
                    record: record.eventID || 'unknown',
                    status: 'error',
                    message: error.message
                });
            }
        }
    }
    
    return {
        statusCode: 200,
        body: JSON.stringify({
            message: 'DynamoDB stream processing completed',
            results: results
        })
    };
}

async function handleSNSEvent(event) {
    const results = [];
    
    for (const record of event.Records) {
        try {
            const snsMessage = JSON.parse(record.Sns.Message);
            const subject = record.Sns.Subject;
            
            console.log(`Processing SNS message: ${subject}`);
            
            // Process the SNS message
            const result = await processSNSMessage(snsMessage, subject);
            results.push(result);
            
        } catch (error) {
            console.error('Error processing SNS record:', error);
            results.push({
                message_id: record.Sns.MessageId || 'unknown',
                status: 'error',
                message: error.message
            });
        }
    }
    
    return {
        statusCode: 200,
        body: JSON.stringify({
            message: 'SNS event processing completed',
            results: results
        })
    };
}

async function handleApiGatewayEvent(event, context) {
    const httpMethod = event.httpMethod;
    const path = event.path;
    
    if (httpMethod === 'POST' && path.includes('/notify')) {
        try {
            const body = JSON.parse(event.body || '{}');
            return await sendCustomNotification(body);
        } catch (error) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    error: 'Invalid JSON',
                    message: 'Request body must be valid JSON'
                })
            };
        }
    }
    
    return {
        statusCode: 404,
        body: JSON.stringify({
            error: 'Not found',
            message: 'Endpoint not found'
        })
    };
}

async function sendProcessingNotification(fileId, filename, status) {
    try {
        const message = {
            file_id: fileId,
            filename: filename,
            status: status,
            timestamp: new Date().toISOString(),
            message: `File '${filename}' processing ${status}`
        };
        
        // Log the notification
        console.log('Notification:', JSON.stringify(message, null, 2));
        
        // If SNS topic is configured, send to SNS
        if (SNS_TOPIC_ARN) {
            await sns.publish({
                TopicArn: SNS_TOPIC_ARN,
                Subject: `File Processing ${status.charAt(0).toUpperCase() + status.slice(1)}`,
                Message: JSON.stringify(message, null, 2)
            }).promise();
        }
        
        // Update DynamoDB with notification status
        await updateNotificationStatus(fileId, 'sent');
        
        return {
            file_id: fileId,
            status: 'success',
            message: 'Notification sent successfully'
        };
        
    } catch (error) {
        console.error('Error sending processing notification:', error);
        await updateNotificationStatus(fileId, 'failed');
        throw error;
    }
}

async function sendCustomNotification(notificationData) {
    try {
        const notificationType = notificationData.type || 'general';
        const recipient = notificationData.recipient || '';
        const message = notificationData.message || '';
        
        if (!message) {
            return {
                statusCode: 400,
                body: JSON.stringify({
                    error: 'Missing message',
                    message: 'Notification message is required'
                })
            };
        }
        
        // Create notification payload
        const notification = {
            type: notificationType,
            recipient: recipient,
            message: message,
            timestamp: new Date().toISOString()
        };
        
        // Log the notification
        console.log('Custom notification:', JSON.stringify(notification, null, 2));
        
        // Send via webhook if URL is provided
        const webhookUrl = notificationData.webhook_url;
        if (webhookUrl) {
            await sendWebhookNotification(webhookUrl, notification);
        }
        
        // Send to SNS if topic is configured
        if (SNS_TOPIC_ARN) {
            await sns.publish({
                TopicArn: SNS_TOPIC_ARN,
                Subject: `Custom Notification: ${notificationType}`,
                Message: JSON.stringify(notification, null, 2)
            }).promise();
        }
        
        return {
            statusCode: 200,
            body: JSON.stringify({
                message: 'Notification sent successfully',
                notification_id: `notif_${Math.floor(Date.now() / 1000)}`
            })
        };
        
    } catch (error) {
        console.error('Error sending custom notification:', error);
        return {
            statusCode: 500,
            body: JSON.stringify({
                error: 'Notification failed',
                message: error.message
            })
        };
    }
}

async function sendWebhookNotification(webhookUrl, notification) {
    return new Promise((resolve, reject) => {
        const data = JSON.stringify(notification);
        const url = new URL(webhookUrl);
        
        const options = {
            hostname: url.hostname,
            port: url.port || (url.protocol === 'https:' ? 443 : 80),
            path: url.pathname + url.search,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(data)
            },
            timeout: 10000
        };
        
        const req = https.request(options, (res) => {
            let responseData = '';
            
            res.on('data', (chunk) => {
                responseData += chunk;
            });
            
            res.on('end', () => {
                if (res.statusCode === 200) {
                    console.log(`Webhook notification sent successfully to ${webhookUrl}`);
                    resolve(responseData);
                } else {
                    console.warn(`Webhook notification failed with status ${res.statusCode}`);
                    resolve(responseData);
                }
            });
        });
        
        req.on('error', (error) => {
            console.error('Error sending webhook notification:', error);
            reject(error);
        });
        
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('Webhook request timeout'));
        });
        
        req.write(data);
        req.end();
    });
}

async function processSNSMessage(message, subject) {
    try {
        // Log the SNS message processing
        console.log(`Processing SNS message with subject: ${subject}`);
        
        // In a real implementation, you might route messages based on subject or content
        // For now, just log and acknowledge
        
        return {
            subject: subject,
            status: 'processed',
            message: 'SNS message processed successfully'
        };
        
    } catch (error) {
        console.error('Error processing SNS message:', error);
        throw error;
    }
}

async function updateNotificationStatus(fileId, status) {
    try {
        await dynamodb.update({
            TableName: DYNAMODB_TABLE,
            Key: { file_id: fileId, version: 1 },
            UpdateExpression: 'SET notification_status = :status, notification_timestamp = :timestamp',
            ExpressionAttributeValues: {
                ':status': status,
                ':timestamp': Math.floor(Date.now() / 1000)
            }
        }).promise();
        
        console.log(`Updated notification status for file ${fileId}: ${status}`);
        
    } catch (error) {
        console.error('Error updating notification status:', error);
        // Don't throw here as this is a secondary operation
    }
}

// Export functions for testing
module.exports = {
    handler: exports.handler,
    handleDynamoDBStream,
    handleSNSEvent,
    handleApiGatewayEvent,
    sendProcessingNotification,
    sendCustomNotification,
    sendWebhookNotification,
    processSNSMessage,
    updateNotificationStatus
};