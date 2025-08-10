import json
import boto3
import os
import uuid
from datetime import datetime
from PIL import Image
import io
import logging

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize AWS clients
s3_client = boto3.client('s3')
dynamodb = boto3.resource('dynamodb')

# Environment variables
DYNAMODB_TABLE = os.environ.get('DYNAMODB_TABLE_NAME')
S3_BUCKET = os.environ.get('S3_BUCKET_NAME')

def lambda_handler(event, context):
    """
    Lambda function to process uploaded files
    Handles S3 events and API Gateway requests
    """
    try:
        logger.info(f"Received event: {json.dumps(event)}")
        
        # Handle S3 event
        if 'Records' in event:
            return handle_s3_event(event)
        
        # Handle API Gateway event
        elif 'httpMethod' in event:
            return handle_api_gateway_event(event, context)
        
        else:
            return {
                'statusCode': 400,
                'body': json.dumps({
                    'error': 'Unsupported event type',
                    'message': 'This function handles S3 events and API Gateway requests'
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

def handle_s3_event(event):
    """Handle S3 PUT events for file processing"""
    results = []
    
    for record in event['Records']:
        bucket_name = record['s3']['bucket']['name']
        object_key = record['s3']['object']['key']
        
        logger.info(f"Processing file: {object_key} from bucket: {bucket_name}")
        
        try:
            # Process the file
            result = process_file(bucket_name, object_key)
            results.append(result)
            
        except Exception as e:
            logger.error(f"Error processing file {object_key}: {str(e)}")
            results.append({
                'file': object_key,
                'status': 'error',
                'message': str(e)
            })
    
    return {
        'statusCode': 200,
        'body': json.dumps({
            'message': 'File processing completed',
            'results': results
        })
    }

def handle_api_gateway_event(event, context):
    """Handle API Gateway requests"""
    http_method = event['httpMethod']
    path = event['path']
    
    if http_method == 'POST' and '/process' in path:
        # Extract file ID from path
        path_parts = path.split('/')
        if len(path_parts) >= 3:
            file_id = path_parts[-2]  # Assuming path like /api/files/{id}/process
            return process_file_by_id(file_id)
    
    return {
        'statusCode': 404,
        'body': json.dumps({
            'error': 'Not found',
            'message': 'Endpoint not found'
        })
    }

def process_file(bucket_name, object_key):
    """Process a file from S3"""
    try:
        # Get file metadata
        response = s3_client.head_object(Bucket=bucket_name, Key=object_key)
        content_type = response.get('ContentType', '')
        file_size = response.get('ContentLength', 0)
        
        # Generate file ID
        file_id = str(uuid.uuid4())
        
        # Initialize metadata
        metadata = {
            'file_id': file_id,
            'filename': object_key.split('/')[-1],
            'upload_timestamp': int(datetime.now().timestamp()),
            'file_size': file_size,
            'content_type': content_type,
            'processing_status': 'processing',
            's3_key': object_key,
            'metadata': {}
        }
        
        # Process based on content type
        if content_type.startswith('image/'):
            metadata = process_image(bucket_name, object_key, metadata)
        elif content_type == 'application/pdf':
            metadata = process_document(bucket_name, object_key, metadata)
        else:
            metadata['processing_status'] = 'completed'
            metadata['metadata']['type'] = 'generic'
        
        # Save metadata to DynamoDB
        save_metadata(metadata)
        
        logger.info(f"Successfully processed file: {object_key}")
        return {
            'file': object_key,
            'file_id': file_id,
            'status': 'success',
            'processing_status': metadata['processing_status']
        }
        
    except Exception as e:
        logger.error(f"Error processing file {object_key}: {str(e)}")
        raise e

def process_image(bucket_name, object_key, metadata):
    """Process image files - resize and extract metadata"""
    try:
        # Download image from S3
        response = s3_client.get_object(Bucket=bucket_name, Key=object_key)
        image_data = response['Body'].read()
        
        # Open image with PIL
        image = Image.open(io.BytesIO(image_data))
        
        # Extract image metadata
        width, height = image.size
        format_name = image.format
        mode = image.mode
        
        metadata['metadata'].update({
            'dimensions': {'width': width, 'height': height},
            'format': format_name,
            'mode': mode,
            'type': 'image'
        })
        
        # Create thumbnail (max 200x200)
        if width > 200 or height > 200:
            thumbnail = image.copy()
            thumbnail.thumbnail((200, 200), Image.Resampling.LANCZOS)
            
            # Save thumbnail to S3
            thumbnail_key = f"thumbnails/{object_key.split('/')[-1]}"
            thumbnail_buffer = io.BytesIO()
            thumbnail.save(thumbnail_buffer, format=format_name or 'JPEG')
            thumbnail_buffer.seek(0)
            
            s3_client.put_object(
                Bucket=bucket_name,
                Key=thumbnail_key,
                Body=thumbnail_buffer.getvalue(),
                ContentType=metadata['content_type']
            )
            
            metadata['metadata']['thumbnail_key'] = thumbnail_key
        
        metadata['processing_status'] = 'completed'
        return metadata
        
    except Exception as e:
        logger.error(f"Error processing image {object_key}: {str(e)}")
        metadata['processing_status'] = 'failed'
        metadata['metadata']['error'] = str(e)
        return metadata

def process_document(bucket_name, object_key, metadata):
    """Process document files - extract basic metadata"""
    try:
        # For now, just mark as processed
        # In a real implementation, you might use libraries like PyPDF2
        metadata['metadata'].update({
            'type': 'document',
            'format': 'pdf'
        })
        
        metadata['processing_status'] = 'completed'
        return metadata
        
    except Exception as e:
        logger.error(f"Error processing document {object_key}: {str(e)}")
        metadata['processing_status'] = 'failed'
        metadata['metadata']['error'] = str(e)
        return metadata

def process_file_by_id(file_id):
    """Process a file by its ID (API Gateway trigger)"""
    try:
        # Get file metadata from DynamoDB
        table = dynamodb.Table(DYNAMODB_TABLE)
        response = table.get_item(Key={'file_id': file_id})
        
        if 'Item' not in response:
            return {
                'statusCode': 404,
                'body': json.dumps({
                    'error': 'File not found',
                    'message': f'File with ID {file_id} not found'
                })
            }
        
        item = response['Item']
        s3_key = item['s3_key']
        
        # Reprocess the file
        result = process_file(S3_BUCKET, s3_key)
        
        return {
            'statusCode': 200,
            'body': json.dumps({
                'message': 'File processing initiated',
                'file_id': file_id,
                'result': result
            })
        }
        
    except Exception as e:
        logger.error(f"Error processing file by ID {file_id}: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({
                'error': 'Processing failed',
                'message': str(e)
            })
        }

def save_metadata(metadata):
    """Save file metadata to DynamoDB"""
    try:
        table = dynamodb.Table(DYNAMODB_TABLE)
        
        # Add version for sort key
        metadata['version'] = 1
        
        table.put_item(Item=metadata)
        logger.info(f"Saved metadata for file: {metadata['file_id']}")
        
    except Exception as e:
        logger.error(f"Error saving metadata: {str(e)}")
        raise e