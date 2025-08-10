# CloudFlow Serverless Platform

[![AWS](https://img.shields.io/badge/AWS-Cloud%20Native-orange)](https://aws.amazon.com/)
[![Terraform](https://img.shields.io/badge/Terraform-Infrastructure%20as%20Code-blue)](https://terraform.io/)
[![Node.js](https://img.shields.io/badge/Node.js-18.x-green)](https://nodejs.org/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> A cloud-native file processing platform built with AWS serverless architecture, featuring microservices design, Lambda functions, real-time monitoring, and Infrastructure as Code - optimized for AWS Free Tier.

## 🚀 Quick Start

```bash
# Clone the repository
git clone https://github.com/chandan1819/cloudflow-serverless-platform.git
cd cloudflow-serverless-platform

# Install dependencies
npm install

# Deploy infrastructure
terraform init
terraform apply -auto-approve

# Deploy application
./scripts/deploy-all.sh
```

## 📋 Table of Contents

- [Architecture Overview](#-architecture-overview)
- [Features](#-features)
- [Technology Stack](#-technology-stack)
- [Getting Started](#-getting-started)
- [API Documentation](#-api-documentation)
- [Deployment](#-deployment)
- [Monitoring](#-monitoring)
- [Cost Optimization](#-cost-optimization)
- [Testing](#-testing)
- [Contributing](#-contributing)

## 🏗️ Architecture Overview

```mermaid
graph TB
    subgraph "Client Layer"
        UI[Web UI/Mobile App]
        CLI[CLI Tools]
    end
    
    subgraph "API Gateway Layer"
        AGW[API Gateway]
        ALB[Application Load Balancer]
    end
    
    subgraph "Compute Layer"
        EC2[EC2 t2.micro]
        API[Node.js API Server]
        LF1[File Processor Lambda]
        LF2[Notification Service Lambda]
        LF3[Alert Processor Lambda]
    end
    
    subgraph "Storage Layer"
        S3[S3 Bucket]
        DDB[DynamoDB]
    end
    
    subgraph "Monitoring Layer"
        CW[CloudWatch]
        SNS[SNS Topics]
        DASH[CloudWatch Dashboard]
    end
    
    UI --> AGW
    CLI --> AGW
    AGW --> ALB
    ALB --> EC2
    EC2 --> API
    API --> LF1
    API --> LF2
    API --> S3
    API --> DDB
    LF1 --> S3
    LF1 --> DDB
    LF2 --> SNS
    CW --> LF3
    LF3 --> SNS
    API --> CW
    CW --> DASH
```

## ✨ Features

### 🔄 **File Processing Pipeline**
- Secure multi-part file upload with validation
- Automated processing workflows using Lambda functions
- Real-time status tracking and notifications
- Support for images, documents, and custom file types

### 🏗️ **Microservices Architecture**
- Service separation with clear boundaries
- Event-driven communication between services
- Independent scaling and deployment
- Fault isolation and graceful degradation

### 📊 **Monitoring & Observability**
- Custom CloudWatch metrics and alarms
- Real-time dashboards and visualizations
- Structured logging with request tracing
- Proactive alerting via SNS and webhooks

### 💰 **Cost Optimization**
- Designed for AWS Free Tier compliance
- Automated resource cleanup and lifecycle policies
- Cost monitoring and budget alerts
- Right-sized resource allocation

### 🔒 **Security & Compliance**
- IAM roles with least privilege access
- Input validation and sanitization
- Encryption at rest and in transit
- Comprehensive audit logging

## 🛠️ Technology Stack

### **Backend**
- **Runtime**: Node.js 18.x
- **Framework**: Express.js
- **Database**: DynamoDB
- **Storage**: Amazon S3
- **Compute**: AWS Lambda, EC2

### **Infrastructure**
- **IaC**: Terraform
- **Monitoring**: CloudWatch, SNS
- **Networking**: VPC, API Gateway, ALB
- **Security**: IAM, Security Groups

### **Development**
- **Testing**: Jest, Supertest
- **CI/CD**: GitHub Actions
- **Code Quality**: ESLint, Prettier
- **Documentation**: OpenAPI, Markdown

## 🚀 Getting Started

### Prerequisites
- AWS CLI configured with appropriate permissions
- Terraform >= 1.0
- Node.js >= 18.x
- npm or yarn

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/chandan1819/cloudflow-serverless-platform.git
   cd cloudflow-serverless-platform
   ```

2. **Install dependencies**
   ```bash
   npm install
   cd src/api && npm install
   ```

3. **Configure environment**
   ```bash
   cp .env.example .env
   # Edit .env with your AWS configuration
   ```

4. **Deploy infrastructure**
   ```bash
   terraform init
   terraform plan
   terraform apply
   ```

5. **Deploy application**
   ```bash
   ./scripts/deploy-all.sh
   ```

## 📚 API Documentation

### Core Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/files` | Upload file |
| `GET` | `/api/files` | List files with pagination |
| `GET` | `/api/metadata/{id}` | Get file metadata |
| `POST` | `/api/process/{id}` | Trigger file processing |

### Health Checks

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Basic health check |
| `GET` | `/health/detailed` | Detailed system health |
| `GET` | `/health/ready` | Readiness probe |
| `GET` | `/health/live` | Liveness probe |

### Example Usage

```bash
# Upload a file
curl -X POST http://localhost:3000/api/files \
  -F "file=@example.jpg" \
  -F "description=Test image" \
  -F "tags=test,demo"

# List files
curl http://localhost:3000/api/files?page=1&limit=10

# Process file
curl -X POST http://localhost:3000/api/process/{fileId} \
  -H "Content-Type: application/json" \
  -d '{"processingType": "image-resize", "options": {"width": 800, "height": 600}}'
```

For complete API documentation, see [API Specification](docs/api-specification.yaml).

## 🚀 Deployment

### Local Development
```bash
npm run dev
```

### Production Deployment
```bash
# Build and deploy all components
./scripts/deploy-all.sh

# Deploy specific components
./scripts/build-api.sh
./scripts/build-lambda.sh
./scripts/package-lambda-function.sh
```

### Infrastructure Management
```bash
# Plan changes
terraform plan

# Apply changes
terraform apply

# Destroy infrastructure
terraform destroy
```

## 📊 Monitoring

### Custom Metrics
- **FileUpload**: Number of files uploaded
- **ProcessingRequest**: Processing requests initiated
- **ProcessingDuration**: Time taken for processing
- **ErrorRate**: Application error percentage
- **ResponseTime**: API response times

### Alarms
- **HighErrorRate**: Alert when error rate > 5%
- **HighLatency**: Alert when response time > 2s
- **ProcessingFailures**: Alert on processing failures

### Setup Monitoring
```bash
# Setup CloudWatch alarms
./scripts/setup-alerting-complete.sh

# Configure cost monitoring
./scripts/setup-cost-monitoring.sh

# Generate cost optimization report
./scripts/cost-optimization-report.sh
```

## 💰 Cost Optimization

### AWS Free Tier Compliance
- **EC2**: t2.micro instance (750 hours/month)
- **Lambda**: 1M requests + 400,000 GB-seconds/month
- **S3**: 5GB storage + 20,000 GET requests/month
- **DynamoDB**: 25GB storage + 25 RCU/WCU
- **API Gateway**: 1M requests/month
- **CloudWatch**: 10 custom metrics + 5GB logs

### Monthly Cost Estimate: **$0** (within Free Tier limits)

## 🧪 Testing

### Run Tests
```bash
# Unit tests
npm test

# Integration tests
npm run test:integration

# End-to-end tests
npm run test:e2e

# Load tests
npm run test:load
```

### Test Coverage
- **Unit Tests**: 85%+ code coverage
- **Integration Tests**: API endpoint validation
- **E2E Tests**: Complete user workflows
- **Load Tests**: Performance validation

## 📁 Project Structure

```
cloudflow-serverless-platform/
├── src/
│   ├── api/                    # Node.js API Server
│   │   ├── routes/            # API route handlers
│   │   ├── services/          # Business logic services
│   │   ├── middleware/        # Express middleware
│   │   └── __tests__/         # Test files
│   └── lambda/                # Lambda functions
│       ├── file-processor/    # File processing Lambda
│       ├── notification-service/ # Notification Lambda
│       └── alert-processor/   # Alert processing Lambda
├── terraform/                 # Infrastructure as Code
│   ├── modules/              # Reusable Terraform modules
│   ├── main.tf              # Main configuration
│   ├── variables.tf         # Input variables
│   └── outputs.tf           # Output values
├── scripts/                  # Deployment scripts
├── docs/                    # Documentation
└── .kiro/                   # Kiro IDE specifications
```

## 📖 Documentation

- [Project Overview](docs/PROJECT_OVERVIEW.md) - Complete project documentation
- [Technical Deep Dive](docs/TECHNICAL_DEEP_DIVE.md) - Implementation details
- [Interview Guide](docs/INTERVIEW_GUIDE.md) - Interview preparation
- [Architecture Documentation](docs/architecture.md) - System design details
- [Terraform Documentation](docs/terraform-documentation.md) - Infrastructure details

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- AWS for providing excellent cloud services
- Terraform for Infrastructure as Code capabilities
- The open-source community for amazing tools and libraries

## 📞 Contact

**Chandan** - [GitHub](https://github.com/chandan1819)

Project Link: [https://github.com/chandan1819/cloudflow-serverless-platform](https://github.com/chandan1819/cloudflow-serverless-platform)

---

⭐ **Star this repository if you found it helpful!**