# AWS Microservices Platform API

REST API server for the AWS microservices platform, designed to run on EC2 instances.

## Features

- Express.js REST API server
- Health check endpoints
- AWS SDK integration (S3, DynamoDB, Lambda)
- Environment-based configuration
- Security middleware (Helmet, CORS)
- Request logging and compression
- Error handling and validation

## Quick Start

1. Install dependencies:
```bash
npm install
```

2. Copy environment template:
```bash
cp .env.example .env
```

3. Configure your AWS credentials and settings in `.env`

4. Start the development server:
```bash
npm run dev
```

5. Check health status:
```bash
curl http://localhost:3000/health
```

## Available Scripts

- `npm start` - Start production server
- `npm run dev` - Start development server with nodemon
- `npm test` - Run tests
- `npm run test:watch` - Run tests in watch mode

## API Endpoints

### Health Checks
- `GET /health` - Basic health check
- `GET /health/detailed` - Detailed health check with AWS service status
- `GET /health/ready` - Readiness probe
- `GET /health/live` - Liveness probe

### API Routes (Coming Soon)
- `GET /api/files` - List uploaded files
- `POST /api/files` - Upload file to S3
- `GET /api/metadata/:id` - Get file metadata
- `POST /api/process/:id` - Trigger file processing

## Environment Variables

See `.env.example` for all available configuration options.

## AWS Services Integration

This API integrates with:
- **S3** - File storage and uploads
- **DynamoDB** - Metadata storage
- **Lambda** - Serverless function invocation
- **CloudWatch** - Logging and monitoring