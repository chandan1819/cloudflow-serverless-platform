package test

import (
	"testing"

	"github.com/gruntwork-io/terratest/modules/terraform"
	"github.com/stretchr/testify/assert"
)

func TestTerraformInfrastructure(t *testing.T) {
	t.Parallel()

	terraformOptions := terraform.WithDefaultRetryableErrors(t, &terraform.Options{
		TerraformDir: "../",
		Vars: map[string]interface{}{
			"project_name": "test-project",
			"environment":  "test",
		},
		NoColor: true,
	})

	defer terraform.Destroy(t, terraformOptions)

	// Test Terraform plan
	t.Run("TerraformPlan", func(t *testing.T) {
		terraform.InitAndPlan(t, terraformOptions)
	})

	// Test Terraform apply
	t.Run("TerraformApply", func(t *testing.T) {
		terraform.InitAndApply(t, terraformOptions)

		// Validate outputs
		vpcId := terraform.Output(t, terraformOptions, "vpc_id")
		assert.NotEmpty(t, vpcId)

		s3BucketName := terraform.Output(t, terraformOptions, "s3_bucket_name")
		assert.NotEmpty(t, s3BucketName)

		dynamodbTableName := terraform.Output(t, terraformOptions, "dynamodb_table_name")
		assert.NotEmpty(t, dynamodbTableName)
	})
}

func TestVPCModule(t *testing.T) {
	t.Parallel()

	terraformOptions := &terraform.Options{
		TerraformDir: "../modules/vpc",
		Vars: map[string]interface{}{
			"project_name": "test-vpc",
			"environment":  "test",
		},
	}

	defer terraform.Destroy(t, terraformOptions)

	terraform.InitAndApply(t, terraformOptions)

	// Validate VPC outputs
	vpcId := terraform.Output(t, terraformOptions, "vpc_id")
	assert.NotEmpty(t, vpcId)

	publicSubnetIds := terraform.OutputList(t, terraformOptions, "public_subnet_ids")
	assert.NotEmpty(t, publicSubnetIds)

	privateSubnetIds := terraform.OutputList(t, terraformOptions, "private_subnet_ids")
	assert.NotEmpty(t, privateSubnetIds)
}

func TestStorageModule(t *testing.T) {
	t.Parallel()

	terraformOptions := &terraform.Options{
		TerraformDir: "../modules/storage",
		Vars: map[string]interface{}{
			"project_name": "test-storage",
			"environment":  "test",
		},
	}

	defer terraform.Destroy(t, terraformOptions)

	terraform.InitAndApply(t, terraformOptions)

	// Validate storage outputs
	s3BucketName := terraform.Output(t, terraformOptions, "s3_bucket_name")
	assert.NotEmpty(t, s3BucketName)

	dynamodbTableName := terraform.Output(t, terraformOptions, "dynamodb_table_name")
	assert.NotEmpty(t, dynamodbTableName)
}

func TestComputeModule(t *testing.T) {
	t.Parallel()

	// Mock VPC data for compute module
	terraformOptions := &terraform.Options{
		TerraformDir: "../modules/compute",
		Vars: map[string]interface{}{
			"project_name":      "test-compute",
			"environment":       "test",
			"vpc_id":           "vpc-12345678",
			"public_subnet_id": "subnet-12345678",
			"security_group_id": "sg-12345678",
		},
	}

	// Only test plan for compute module to avoid creating actual EC2 instances
	terraform.InitAndPlan(t, terraformOptions)
}

func TestServerlessModule(t *testing.T) {
	t.Parallel()

	terraformOptions := &terraform.Options{
		TerraformDir: "../modules/serverless",
		Vars: map[string]interface{}{
			"project_name":        "test-serverless",
			"environment":         "test",
			"s3_bucket_name":      "test-bucket",
			"dynamodb_table_name": "test-table",
		},
	}

	defer terraform.Destroy(t, terraformOptions)

	terraform.InitAndApply(t, terraformOptions)

	// Validate serverless outputs
	fileProcessorArn := terraform.Output(t, terraformOptions, "file_processor_function_arn")
	assert.NotEmpty(t, fileProcessorArn)

	notificationServiceArn := terraform.Output(t, terraformOptions, "notification_service_function_arn")
	assert.NotEmpty(t, notificationServiceArn)
}