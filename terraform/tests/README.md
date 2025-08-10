# Terraform Infrastructure Tests

This directory contains comprehensive tests for the AWS Microservices Platform Terraform infrastructure.

## Test Types

### 1. Unit Tests (`infrastructure_test.go`)
- Tests individual Terraform modules
- Validates resource creation and configuration
- Tests module outputs and dependencies
- Fast execution, no actual AWS resources created during plan-only tests

### 2. Security Compliance Tests (`security_test.go`)
- Validates security best practices
- Checks IAM policies for least privilege
- Ensures encryption is enabled for storage resources
- Validates security group rules
- Uses Checkov for additional security scanning

### 3. Cost Optimization Tests (`cost_test.go`)
- Ensures Free Tier compliance
- Validates instance types and resource sizes
- Checks for expensive resources
- Validates cost optimization configurations

### 4. Checkov Security Scanning
- Automated security policy checking
- Infrastructure as Code security best practices
- Compliance with AWS security standards
- Custom policy support

## Prerequisites

### Go Environment
```bash
# Install Go 1.21 or later
go version

# Initialize Go modules
make init
```

### Python Environment (for Checkov)
```bash
# Install Python 3.7 or later
python3 --version

# Install Checkov
pip install checkov
```

### AWS Credentials
```bash
# Configure AWS credentials
aws configure

# Or set environment variables
export AWS_ACCESS_KEY_ID="your-access-key"
export AWS_SECRET_ACCESS_KEY="your-secret-key"
export AWS_DEFAULT_REGION="us-east-1"
```

## Running Tests

### Quick Start
```bash
# Run all tests
make test

# Run specific test types
make test-unit
make test-security
make test-cost
```

### Individual Test Commands

#### Unit Tests
```bash
# Run all unit tests
go test -v ./...

# Run specific test
go test -v -run TestVPCModule ./...

# Run with timeout
go test -v -timeout 30m ./...
```

#### Security Tests
```bash
# Run Checkov security scan
make test-security

# Run Go security tests
go test -v -run TestSecurityCompliance ./...
```

#### Cost Tests
```bash
# Run cost optimization tests
make test-cost

# Run specific cost test
go test -v -run TestFreeTierCompliance ./...
```

### Integration Tests (Creates Real Resources)
```bash
# WARNING: This creates actual AWS resources and may incur costs
make test-integration

# Or run specific integration test
go test -v -timeout 60m -tags=integration -run TestTerraformInfrastructure ./...
```

## Test Configuration

### Checkov Configuration
The `.checkov.yml` file contains:
- Security policies to enforce
- Checks to skip for Free Tier compatibility
- Output format and verbosity settings

### Go Test Configuration
- Test timeout: 30 minutes for unit tests, 60 minutes for integration
- Parallel execution enabled for faster testing
- Automatic cleanup with `defer terraform.Destroy()`

## Test Structure

```
terraform/tests/
├── go.mod                 # Go module definition
├── infrastructure_test.go # Infrastructure unit tests
├── security_test.go       # Security compliance tests
├── cost_test.go          # Cost optimization tests
├── Makefile              # Test automation
├── README.md             # This file
└── .checkov.yml          # Checkov configuration
```

## Best Practices

### Test Organization
- One test file per concern (infrastructure, security, cost)
- Parallel test execution where possible
- Proper cleanup with defer statements
- Meaningful test names and descriptions

### Security Testing
- Test both positive and negative cases
- Validate encryption at rest and in transit
- Check IAM policies for least privilege
- Ensure no hardcoded secrets

### Cost Testing
- Validate Free Tier compliance
- Check for expensive resource types
- Validate resource sizing
- Test lifecycle policies

## Continuous Integration

### Pre-commit Hooks
```bash
# Run pre-commit checks
make pre-commit
```

### CI/CD Pipeline Integration
```yaml
# Example GitHub Actions workflow
- name: Run Terraform Tests
  run: |
    cd terraform/tests
    make deps
    make test
```

## Troubleshooting

### Common Issues

#### AWS Credentials
```bash
# Verify AWS credentials
aws sts get-caller-identity
```

#### Go Dependencies
```bash
# Clean and reinstall dependencies
go clean -modcache
go mod download
```

#### Terraform State
```bash
# Clean up Terraform state
make clean
```

### Test Failures

#### Security Test Failures
- Review Checkov output for specific policy violations
- Update `.checkov.yml` to skip non-applicable checks
- Fix security issues in Terraform code

#### Cost Test Failures
- Ensure instance types are Free Tier eligible
- Check resource configurations for cost optimization
- Review DynamoDB and Lambda configurations

#### Infrastructure Test Failures
- Check AWS service limits
- Verify IAM permissions
- Review Terraform syntax and configuration

## Contributing

### Adding New Tests
1. Follow existing test patterns
2. Use meaningful test names
3. Include proper cleanup
4. Add documentation

### Test Categories
- Unit tests: Fast, no real resources
- Integration tests: Slow, creates real resources
- Security tests: Policy and compliance validation
- Cost tests: Free Tier and optimization validation

### Code Style
- Follow Go testing conventions
- Use table-driven tests where appropriate
- Include error handling and assertions
- Document complex test logic