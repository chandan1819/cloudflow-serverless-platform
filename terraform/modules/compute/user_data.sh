#!/bin/bash

# User Data Script for EC2 Instance
# This script sets up the environment and deploys the REST API application

# Update system packages
yum update -y

# Install Node.js 18.x (LTS)
curl -fsSL https://rpm.nodesource.com/setup_18.x | bash -
yum install -y nodejs

# Install additional packages
yum install -y git wget curl unzip

# Install AWS CLI v2
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip
./aws/install
rm -rf aws awscliv2.zip

# Install CloudWatch agent
wget https://s3.amazonaws.com/amazoncloudwatch-agent/amazon_linux/amd64/latest/amazon-cloudwatch-agent.rpm
rpm -U ./amazon-cloudwatch-agent.rpm
rm -f amazon-cloudwatch-agent.rpm

# Create application directory
mkdir -p /opt/app
cd /opt/app

# Deploy application from S3 bucket (if APPLICATION_S3_BUCKET is provided)
if [ ! -z "${application_s3_bucket}" ]; then
  echo "Deploying application from S3 bucket: ${application_s3_bucket}"
  aws s3 cp s3://${application_s3_bucket}/api.zip ./api.zip
  unzip -o api.zip
  rm api.zip
else
  # Fallback: Create application structure with actual implementation
  echo "Creating application structure locally"
  
  # Create directory structure
  mkdir -p config middleware routes services utils
  
  # Copy package.json
  cat > package.json << 'EOF'
{
  "name": "aws-microservices-api",
  "version": "1.0.0",
  "description": "REST API server for AWS microservices platform",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "dev": "nodemon server.js",
    "test": "jest",
    "test:watch": "jest --watch"
  },
  "dependencies": {
    "express": "^4.18.2",
    "cors": "^2.8.5",
    "helmet": "^7.1.0",
    "morgan": "^1.10.0",
    "dotenv": "^16.3.1",
    "aws-sdk": "^2.1490.0",
    "multer": "^1.4.5-lts.1",
    "joi": "^17.11.0",
    "uuid": "^9.0.1",
    "compression": "^1.7.4"
  },
  "devDependencies": {
    "nodemon": "^3.0.1",
    "jest": "^29.7.0",
    "supertest": "^6.3.3"
  },
  "engines": {
    "node": ">=18.0.0"
  },
  "keywords": [
    "aws",
    "microservices",
    "rest-api",
    "express",
    "terraform"
  ],
  "author": "AWS Microservices Platform",
  "license": "MIT"
}
EOF

  # Create config/config.js
  cat > config/config.js << 'EOF'
require('dotenv').config();

const config = {
  port: process.env.PORT || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  aws: {
    region: process.env.AWS_REGION || 'us-east-1',
    s3Bucket: process.env.S3_BUCKET_NAME,
    dynamoTable: process.env.DYNAMO_TABLE_NAME
  },
  cors: {
    allowedOrigins: process.env.ALLOWED_ORIGINS?.split(',') || ['*']
  },
  upload: {
    maxFileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024, // 10MB
    allowedTypes: process.env.ALLOWED_FILE_TYPES?.split(',') || ['image/jpeg', 'image/png', 'image/gif', 'application/pdf']
  }
};

module.exports = config;
EOF

  # Create routes/health.js
  cat > routes/health.js << 'EOF'
const express = require('express');
const router = express.Router();

router.get('/', (req, res) => {
  res.json({
    success: true,
    data: {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      version: '1.0.0',
      uptime: process.uptime()
    }
  });
});

router.get('/detailed', (req, res) => {
  res.json({
    success: true,
    data: {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
      version: '1.0.0',
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      system: {
        platform: process.platform,
        nodeVersion: process.version,
        pid: process.pid
      }
    }
  });
});

module.exports = router;
EOF

  # Create routes/api.js
  cat > routes/api.js << 'EOF'
const express = require('express');
const router = express.Router();

// Placeholder API routes - will be enhanced in later tasks
router.get('/files', (req, res) => {
  res.json({
    success: true,
    data: {
      files: [],
      message: 'File listing endpoint - implementation pending'
    },
    timestamp: new Date().toISOString()
  });
});

router.post('/files', (req, res) => {
  res.json({
    success: true,
    data: {
      message: 'File upload endpoint - implementation pending'
    },
    timestamp: new Date().toISOString()
  });
});

router.get('/metadata/:id', (req, res) => {
  const { id } = req.params;
  res.json({
    success: true,
    data: {
      fileId: id,
      message: 'Metadata retrieval endpoint - implementation pending'
    },
    timestamp: new Date().toISOString()
  });
});

router.post('/process/:id', (req, res) => {
  const { id } = req.params;
  res.json({
    success: true,
    data: {
      fileId: id,
      message: 'File processing endpoint - implementation pending'
    },
    timestamp: new Date().toISOString()
  });
});

module.exports = router;
EOF

  # Create main server.js
  cat > server.js << 'EOF'
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
require('dotenv').config();

const config = require('./config/config');
const healthRoutes = require('./routes/health');
const apiRoutes = require('./routes/api');

const app = express();

// Security middleware
app.use(helmet());

// CORS configuration
app.use(cors({
  origin: config.cors.allowedOrigins,
  credentials: true
}));

// Compression middleware
app.use(compression());

// Logging middleware
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check routes
app.use('/health', healthRoutes);

// API routes
app.use('/api', apiRoutes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'AWS Microservices Platform API',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Endpoint not found'
    },
    timestamp: new Date().toISOString()
  });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('Error:', err);
  
  res.status(err.status || 500).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_SERVER_ERROR',
      message: process.env.NODE_ENV === 'production' 
        ? 'Internal server error' 
        : err.message
    },
    timestamp: new Date().toISOString()
  });
});

const PORT = config.port;

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});

module.exports = app;
EOF
fi

# Install npm dependencies
npm install --production

# Create environment file with dynamic values
cat > .env << EOF
NODE_ENV=production
PORT=3000
AWS_REGION=${aws_region}
PROJECT_NAME=${project_name}
ENVIRONMENT=${environment}
S3_BUCKET_NAME=${s3_bucket_name}
DYNAMO_TABLE_NAME=${dynamo_table_name}
ALLOWED_ORIGINS=*
MAX_FILE_SIZE=10485760
ALLOWED_FILE_TYPES=image/jpeg,image/png,image/gif,application/pdf
EOF

# Set proper ownership and permissions
chown -R ec2-user:ec2-user /opt/app
chmod +x /opt/app/server.js

# Create systemd service file
cat > /etc/systemd/system/${project_name}-api.service << EOF
[Unit]
Description=${project_name} REST API Service
After=network.target

[Service]
Type=simple
User=ec2-user
WorkingDirectory=/opt/app
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=10
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=AWS_REGION=${aws_region}
Environment=PROJECT_NAME=${project_name}
Environment=ENVIRONMENT=${environment}
Environment=S3_BUCKET_NAME=${s3_bucket_name}
Environment=DYNAMO_TABLE_NAME=${dynamo_table_name}

# Logging
StandardOutput=journal
StandardError=journal
SyslogIdentifier=${project_name}-api

[Install]
WantedBy=multi-user.target
EOF

# Enable and start the service
systemctl daemon-reload
systemctl enable ${project_name}-api
systemctl start ${project_name}-api

# Configure CloudWatch agent
cat > /opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json << EOF
{
  "agent": {
    "metrics_collection_interval": 300,
    "run_as_user": "cwagent"
  },
  "logs": {
    "logs_collected": {
      "files": {
        "collect_list": [
          {
            "file_path": "/var/log/messages",
            "log_group_name": "/aws/ec2/${project_name}-${environment}/system",
            "log_stream_name": "{instance_id}/messages"
          },
          {
            "file_path": "/var/log/cloud-init-output.log",
            "log_group_name": "/aws/ec2/${project_name}-${environment}/cloud-init",
            "log_stream_name": "{instance_id}/cloud-init-output"
          }
        ]
      },
      "journal": {
        "log_group_name": "/aws/ec2/${project_name}-${environment}/application",
        "log_stream_name": "{instance_id}/application",
        "unit_paths": [
          "/etc/systemd/system/${project_name}-api.service"
        ]
      }
    }
  },
  "metrics": {
    "namespace": "${project_name}/${environment}",
    "metrics_collected": {
      "cpu": {
        "measurement": [
          "cpu_usage_idle",
          "cpu_usage_iowait",
          "cpu_usage_user",
          "cpu_usage_system"
        ],
        "metrics_collection_interval": 300,
        "totalcpu": true
      },
      "disk": {
        "measurement": [
          "used_percent"
        ],
        "metrics_collection_interval": 300,
        "resources": [
          "*"
        ]
      },
      "diskio": {
        "measurement": [
          "io_time",
          "read_bytes",
          "write_bytes",
          "reads",
          "writes"
        ],
        "metrics_collection_interval": 300,
        "resources": [
          "*"
        ]
      },
      "mem": {
        "measurement": [
          "mem_used_percent"
        ],
        "metrics_collection_interval": 300
      },
      "netstat": {
        "measurement": [
          "tcp_established",
          "tcp_time_wait"
        ],
        "metrics_collection_interval": 300
      },
      "swap": {
        "measurement": [
          "swap_used_percent"
        ],
        "metrics_collection_interval": 300
      }
    }
  }
}
EOF

# Start CloudWatch agent
/opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl \
  -a fetch-config \
  -m ec2 \
  -c file:/opt/aws/amazon-cloudwatch-agent/etc/amazon-cloudwatch-agent.json \
  -s

# Create application deployment script for future updates
cat > /opt/app/deploy.sh << 'EOF'
#!/bin/bash
# Application deployment script for updates

set -e

APP_DIR="/opt/app"
SERVICE_NAME="${project_name}-api"
BACKUP_DIR="/opt/app-backup-$(date +%Y%m%d-%H%M%S)"

echo "Starting application deployment..."

# Stop the service
sudo systemctl stop $SERVICE_NAME

# Create backup
sudo cp -r $APP_DIR $BACKUP_DIR
echo "Backup created at $BACKUP_DIR"

# Deploy new version (from S3 if available)
if [ ! -z "${application_s3_bucket}" ]; then
  echo "Downloading latest version from S3..."
  cd $APP_DIR
  aws s3 cp s3://${application_s3_bucket}/api.zip ./api.zip
  unzip -o api.zip
  rm api.zip
  
  # Install/update dependencies
  npm install --production
fi

# Set permissions
sudo chown -R ec2-user:ec2-user $APP_DIR

# Start the service
sudo systemctl start $SERVICE_NAME

# Check service status
sleep 5
if sudo systemctl is-active --quiet $SERVICE_NAME; then
  echo "Deployment successful! Service is running."
  # Clean up old backup (keep only last 3)
  sudo find /opt -name "app-backup-*" -type d | sort | head -n -3 | xargs sudo rm -rf
else
  echo "Deployment failed! Rolling back..."
  sudo systemctl stop $SERVICE_NAME
  sudo rm -rf $APP_DIR
  sudo mv $BACKUP_DIR $APP_DIR
  sudo systemctl start $SERVICE_NAME
  exit 1
fi
EOF

chmod +x /opt/app/deploy.sh
chown ec2-user:ec2-user /opt/app/deploy.sh

# Wait for service to start and verify
sleep 10

# Check if service is running
if systemctl is-active --quiet ${project_name}-api; then
  echo "Service ${project_name}-api is running successfully"
  # Test the health endpoint
  curl -f http://localhost:3000/health || echo "Health check failed"
else
  echo "Service ${project_name}-api failed to start"
  systemctl status ${project_name}-api
fi

# Log completion
echo "User data script completed successfully" >> /var/log/user-data.log
echo "Application should be running on port 3000" >> /var/log/user-data.log
echo "Service status: $(systemctl is-active ${project_name}-api)" >> /var/log/user-data.log