const express = require('express');
const router = express.Router();
const AWS = require('aws-sdk');
const { loggingService } = require('../services/loggingService');
const { metricsService } = require('../services/metricsService');

// Initialize AWS Lambda service
const lambda = new AWS.Lambda();

/**
 * Proxy request to Lambda function for processing
 * POST /api/lambda/process
 */
router.post('/process', async (req, res) => {
    try {
        const { fileId, processingType, options } = req.body;

        if (!fileId || !processingType) {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'MISSING_REQUIRED_FIELDS',
                    message: 'fileId and processingType are required'
                }
            });
        }

        // Determine Lambda function name based on processing type
        const functionName = processingType.includes('image') ? 
            process.env.FILE_PROCESSOR_FUNCTION_NAME || 'file-processor' :
            process.env.NOTIFICATION_SERVICE_FUNCTION_NAME || 'notification-service';

        // Prepare Lambda payload
        const lambdaPayload = {
            httpMethod: 'POST',
            path: '/process',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                fileId,
                processingType,
                options: options || {}
            })
        };

        const lambdaParams = {
            FunctionName: functionName,
            InvocationType: 'RequestResponse',
            Payload: JSON.stringify(lambdaPayload)
        };

        loggingService.info('Invoking Lambda function', {
            functionName,
            fileId,
            processingType
        });

        const startTime = Date.now();
        const result = await lambda.invoke(lambdaParams).promise();
        const duration = Date.now() - startTime;

        // Parse Lambda response
        let lambdaResponse;
        try {
            lambdaResponse = JSON.parse(result.Payload);
        } catch (parseError) {
            throw new Error(`Failed to parse Lambda response: ${parseError.message}`);
        }

        // Handle Lambda errors
        if (result.StatusCode !== 200) {
            throw new Error(`Lambda invocation failed with status ${result.StatusCode}`);
        }

        if (lambdaResponse.errorMessage) {
            throw new Error(`Lambda function error: ${lambdaResponse.errorMessage}`);
        }

        // Parse the body if it's a string (API Gateway format)
        let responseBody = lambdaResponse.body;
        if (typeof responseBody === 'string') {
            try {
                responseBody = JSON.parse(responseBody);
            } catch (parseError) {
                // If parsing fails, use the string as is
                responseBody = { message: responseBody };
            }
        }

        // Send metrics
        await metricsService.putMetric('LambdaInvocation', 1, 'Count', [
            { name: 'FunctionName', value: functionName },
            { name: 'ProcessingType', value: processingType }
        ]);
        await metricsService.putMetric('LambdaInvocationDuration', duration, 'Milliseconds', [
            { name: 'FunctionName', value: functionName }
        ]);

        loggingService.info('Lambda function invoked successfully', {
            functionName,
            fileId,
            duration,
            statusCode: lambdaResponse.statusCode || 200
        });

        res.status(lambdaResponse.statusCode || 200).json({
            success: true,
            data: {
                fileId,
                processingType,
                status: 'processing',
                processingId: responseBody.processingId || `proc-${Date.now()}`,
                estimatedDuration: responseBody.estimatedDuration || 30000,
                lambdaResponse: responseBody
            }
        });

    } catch (error) {
        loggingService.error('Lambda invocation failed', error);

        // Send error metrics
        await metricsService.putMetric('LambdaInvocationError', 1, 'Count', [
            { name: 'ErrorType', value: error.name || 'UnknownError' }
        ]);

        res.status(500).json({
            success: false,
            error: {
                code: 'LAMBDA_INVOCATION_FAILED',
                message: error.message
            }
        });
    }
});

/**
 * Get Lambda function status
 * GET /api/lambda/functions
 */
router.get('/functions', async (req, res) => {
    try {
        const { functionName } = req.query;

        let params = {
            MaxItems: 50
        };

        if (functionName) {
            params.FunctionName = functionName;
        }

        const result = functionName ? 
            await lambda.getFunction({ FunctionName: functionName }).promise() :
            await lambda.listFunctions(params).promise();

        let functions;
        if (functionName) {
            functions = [{
                name: result.Configuration.FunctionName,
                runtime: result.Configuration.Runtime,
                state: result.Configuration.State,
                lastModified: result.Configuration.LastModified,
                codeSize: result.Configuration.CodeSize,
                timeout: result.Configuration.Timeout,
                memorySize: result.Configuration.MemorySize,
                environment: result.Configuration.Environment
            }];
        } else {
            functions = result.Functions.map(func => ({
                name: func.FunctionName,
                runtime: func.Runtime,
                state: func.State,
                lastModified: func.LastModified,
                codeSize: func.CodeSize,
                timeout: func.Timeout,
                memorySize: func.MemorySize
            }));
        }

        await metricsService.putMetric('LambdaFunctionsList', 1, 'Count');

        res.status(200).json({
            success: true,
            data: {
                functions,
                count: functions.length
            }
        });

    } catch (error) {
        loggingService.error('Failed to get Lambda functions', error);

        res.status(500).json({
            success: false,
            error: {
                code: 'LAMBDA_FUNCTIONS_FETCH_FAILED',
                message: error.message
            }
        });
    }
});

/**
 * Invoke Lambda function asynchronously
 * POST /api/lambda/invoke-async
 */
router.post('/invoke-async', async (req, res) => {
    try {
        const { functionName, payload } = req.body;

        if (!functionName || !payload) {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'MISSING_REQUIRED_FIELDS',
                    message: 'functionName and payload are required'
                }
            });
        }

        const lambdaParams = {
            FunctionName: functionName,
            InvocationType: 'Event', // Asynchronous invocation
            Payload: JSON.stringify(payload)
        };

        const result = await lambda.invoke(lambdaParams).promise();

        loggingService.info('Lambda function invoked asynchronously', {
            functionName,
            statusCode: result.StatusCode
        });

        await metricsService.putMetric('LambdaAsyncInvocation', 1, 'Count', [
            { name: 'FunctionName', value: functionName }
        ]);

        res.status(202).json({
            success: true,
            data: {
                functionName,
                invocationType: 'async',
                statusCode: result.StatusCode,
                message: 'Function invoked asynchronously'
            }
        });

    } catch (error) {
        loggingService.error('Async Lambda invocation failed', error);

        res.status(500).json({
            success: false,
            error: {
                code: 'ASYNC_LAMBDA_INVOCATION_FAILED',
                message: error.message
            }
        });
    }
});

module.exports = router;