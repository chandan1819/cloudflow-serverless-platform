# Makefile for Terraform testing

.PHONY: test test-unit test-integration test-security test-cost clean init

# Default target
all: test

# Initialize Go modules
init:
	go mod init terraform-tests || true
	go mod tidy

# Run all tests
test: test-unit test-security test-cost

# Run unit tests (fast, no actual infrastructure)
test-unit:
	@echo "Running Terraform unit tests..."
	go test -v -timeout 30m -tags=unit ./...

# Run integration tests (creates actual infrastructure)
test-integration:
	@echo "Running Terraform integration tests..."
	@echo "WARNING: This will create actual AWS resources and may incur costs!"
	go test -v -timeout 60m -tags=integration ./...

# Run security compliance tests using Checkov
test-security:
	@echo "Running security compliance tests..."
	@if command -v checkov >/dev/null 2>&1; then \
		checkov -d .. --config-file ../.checkov.yml; \
	else \
		echo "Checkov not installed. Installing via pip..."; \
		pip install checkov; \
		checkov -d .. --config-file ../.checkov.yml; \
	fi

# Run cost optimization tests
test-cost:
	@echo "Running cost optimization tests..."
	go test -v -run TestFreeTierCompliance ./...

# Run Terraform validation
validate:
	@echo "Validating Terraform configuration..."
	cd .. && terraform init -backend=false
	cd .. && terraform validate

# Run Terraform format check
fmt-check:
	@echo "Checking Terraform formatting..."
	cd .. && terraform fmt -check -recursive

# Format Terraform files
fmt:
	@echo "Formatting Terraform files..."
	cd .. && terraform fmt -recursive

# Run Terraform plan
plan:
	@echo "Running Terraform plan..."
	cd .. && terraform init
	cd .. && terraform plan -var="project_name=test" -var="environment=test"

# Clean up test artifacts
clean:
	@echo "Cleaning up test artifacts..."
	rm -rf .terraform/
	rm -f terraform.tfstate*
	rm -f .terraform.lock.hcl

# Install test dependencies
deps:
	@echo "Installing test dependencies..."
	go mod download
	@if ! command -v checkov >/dev/null 2>&1; then \
		echo "Installing Checkov..."; \
		pip install checkov; \
	fi

# Run pre-commit checks
pre-commit: fmt validate test-security
	@echo "Pre-commit checks completed successfully!"

# Help target
help:
	@echo "Available targets:"
	@echo "  test           - Run all tests (unit, security, cost)"
	@echo "  test-unit      - Run unit tests only"
	@echo "  test-integration - Run integration tests (creates real resources)"
	@echo "  test-security  - Run security compliance tests with Checkov"
	@echo "  test-cost      - Run cost optimization tests"
	@echo "  validate       - Validate Terraform configuration"
	@echo "  fmt-check      - Check Terraform formatting"
	@echo "  fmt            - Format Terraform files"
	@echo "  plan           - Run Terraform plan"
	@echo "  clean          - Clean up test artifacts"
	@echo "  deps           - Install test dependencies"
	@echo "  pre-commit     - Run pre-commit checks"
	@echo "  help           - Show this help message"