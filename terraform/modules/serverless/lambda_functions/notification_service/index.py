import json
import boto3
import os
import logging
from datetime import datetime
import urllib3

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize AWS clients
dynamodb = boto3.resource('dynamodb')
sns_client = boto3.client('sns')

# Environment variables
DYNAMODB_TABLE = os.environ.get('DYNAMODB_TABLE_NAME')
SNS_TOPIC_ARN = os.environ.get('SNS_TOPIC_ARN', '')

def lambda_handler(event, context):
    """
    Lambda function to send notifications
    Handles DynamoDB streams, SNS events, and API Gateway requests
    """
    try:
        logger.info(f"Received event: {json.dumps(event)}")
        
        # Handle DynamoDB stream event
        if 'Records' in event and event['Records'][0].get('eventSource') == 'aws:dynamodb':
            return handle_dynamodb_stream(event)
        
        # Handle SNS event
        elif 'Records' in event and event['Records'][0].get('EventSource') == 'aws:sns':
            return handle_sns_event(event)
        
        # Handle API Gateway event
        elif 'httpMethod' in event:
            return handle_api_gateway_event(event, context)
        
        else:
            return {
                'statusCode': 400,
                'body': json.dumps({
                    'error': 'Unsupported event type',
                    'message': 'This function handles DynamoDB streams, SNS events, and API Gateway requests'
                })
            }
            
    except Exception as e:
        logger.error(f"Error processing event: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({
                'error': 'Internal server error',
                'message': str(e)
            })
        }

def handle_dynamodb_stream(event):
    """Handle DynamoDB stream events"""
    results = []
    
    for record in event['Records']:
        event_name = record['eventName']
        
        if event_name in ['INSERT', 'MODIFY']:
            try:
                # Extract file metadata from the record
                if 'NewImage' in record['dynamodb']:
                    new_image = record['dynamodb']['NewImage']
                    file_id = new_image.get('file_id', {}).get('S', '')
                    processing_status = new_image.get('processing_status', {}).get('S', '')
                    filename = new_image.get('filename', {}).get('S', '')
                    
                    # Send notification based on processing status
                    if processing_status in ['completed', 'failed']:
                        result = send_processing_notification(file_id, filename, processing_status)
                        results.append(result)
                        
            except Exception as e:
                logger.error(f"Error processing DynamoDB record: {str(e)}")
                results.append({
                    'record': record.get('eventID', 'unknown'),
                    'status': 'error',
                    'message': str(e)
                })
    
    return {
        'statusCode': 200,
        'body': json.dumps({
            'message': 'DynamoDB stream processing completed',
            'results': results
        })
    }

def handle_sns_event(event):
    """Handle SNS events"""
    results = []
    
    for record in event['Records']:
        try:
            sns_message = json.loads(record['Sns']['Message'])
            subject = record['Sns']['Subject']
            
            logger.info(f"Processing SNS message: {subject}")
            
            # Process the SNS message
            result = process_sns_message(sns_message, subject)
            results.append(result)
            
        except Exception as e:
            logger.error(f"Error processing SNS record: {str(e)}")
            results.append({
                'message_id': record['Sns'].get('MessageId', 'unknown'),
                'status': 'error',
                'message': str(e)
            })
    
    return {
        'statusCode': 200,
        'body': json.dumps({
            'message': 'SNS event processing completed',
            'results': results
        })
    }

def handle_api_gateway_event(event, context):
    """Handle API Gateway requests"""
    http_method = event['httpMethod']
    path = event['path']
    
    if http_method == 'POST' and '/notify' in path:
        try:
            body = json.loads(event.get('body', '{}'))
            return send_custom_notification(body)
        except json.JSONDecodeError:
            return {
                'statusCode': 400,
                'body': json.dumps({
                    'error': 'Invalid JSON',
                    'message': 'Request body must be valid JSON'
                })
            }
    
    return {
        'statusCode': 404,
        'body': json.dumps({
            'error': 'Not found',
            'message': 'Endpoint not found'
        })
    }

def send_processing_notification(file_id, filename, status):
    """Send notification about file processing completion"""
    try:
        message = {
            'file_id': file_id,
            'filename': filename,
            'status': status,
            'timestamp': datetime.now().isoformat(),
            'message': f"File '{filename}' processing {status}"
        }
        
        # Log the notification (in a real implementation, you might send emails or webhooks)
        logger.info(f"Notification: {json.dumps(message)}")
        
        # If SNS topic is configured, send to SNS
        if SNS_TOPIC_ARN:
            sns_client.publish(
                TopicArn=SNS_TOPIC_ARN,
                Subject=f"File Processing {status.title()}",
                Message=json.dumps(message, indent=2)
            )
        
        # Update DynamoDB with notification status
        update_notification_status(file_id, 'sent')
        
        return {
            'file_id': file_id,
            'status': 'success',
            'message': 'Notification sent successfully'
        }
        
    except Exception as e:
        logger.error(f"Error sending processing notification: {str(e)}")
        update_notification_status(file_id, 'failed')
        raise e

def send_custom_notification(notification_data):
    """Send custom notification via API"""
    try:
        notification_type = notification_data.get('type', 'general')
        recipient = notification_data.get('recipient', '')
        message = notification_data.get('message', '')
        
        if not message:
            return {
                'statusCode': 400,
                'body': json.dumps({
                    'error': 'Missing message',
                    'message': 'Notification message is required'
                })
            }
        
        # Create notification payload
        notification = {
            'type': notification_type,
            'recipient': recipient,
            'message': message,
            'timestamp': datetime.now().isoformat()
        }
        
        # Log the notification
        logger.info(f"Custom notification: {json.dumps(notification)}")
        
        # Send via webhook if URL is provided
        webhook_url = notification_data.get('webhook_url')
        if webhook_url:
            send_webhook_notification(webhook_url, notification)
        
        # Send to SNS if topic is configured
        if SNS_TOPIC_ARN:
            sns_client.publish(
                TopicArn=SNS_TOPIC_ARN,
                Subject=f"Custom Notification: {notification_type}",
                Message=json.dumps(notification, indent=2)
            )
        
        return {
            'statusCode': 200,
            'body': json.dumps({
                'message': 'Notification sent successfully',
                'notification_id': f"notif_{int(datetime.now().timestamp())}"
            })
        }
        
    except Exception as e:
        logger.error(f"Error sending custom notification: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({
                'error': 'Notification failed',
                'message': str(e)
            })
        }

def send_webhook_notification(webhook_url, notification):
    """Send notification via webhook"""
    try:
        http = urllib3.PoolManager()
        
        response = http.request(
            'POST',
            webhook_url,
            body=json.dumps(notification),
            headers={'Content-Type': 'application/json'},
            timeout=10
        )
        
        if response.status == 200:
            logger.info(f"Webhook notification sent successfully to {webhook_url}")
        else:
            logger.warning(f"Webhook notification failed with status {response.status}")
            
    except Exception as e:
        logger.error(f"Error sending webhook notification: {str(e)}")

def process_sns_message(message, subject):
    """Process SNS message"""
    try:
        # Log the SNS message processing
        logger.info(f"Processing SNS message with subject: {subject}")
        
        # In a real implementation, you might route messages based on subject or content
        # For now, just log and acknowledge
        
        return {
            'subject': subject,
            'status': 'processed',
            'message': 'SNS message processed successfully'
        }
        
    except Exception as e:
        logger.error(f"Error processing SNS message: {str(e)}")
        raise e

def update_notification_status(file_id, status):
    """Update notification status in DynamoDB"""
    try:
        table = dynamodb.Table(DYNAMODB_TABLE)
        
        table.update_item(
            Key={'file_id': file_id, 'version': 1},
            UpdateExpression='SET notification_status = :status, notification_timestamp = :timestamp',
            ExpressionAttributeValues={
                ':status': status,
                ':timestamp': int(datetime.now().timestamp())
            }
        )
        
        logger.info(f"Updated notification status for file {file_id}: {status}")
        
    except Exception as e:
        logger.error(f"Error updating notification status: {str(e)}")
        # Don't raise here as this is a secondary operation