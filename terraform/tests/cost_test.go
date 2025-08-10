package test

import (
	"testing"

	"github.com/gruntwork-io/terratest/modules/terraform"
	"github.com/stretchr/testify/assert"
)

func TestFreeTierCompliance(t *testing.T) {
	t.Parallel()

	terraformOptions := &terraform.Options{
		TerraformDir: "../",
		Vars: map[string]interface{}{
			"project_name": "cost-test",
			"environment":  "test",
		},
	}

	// Test EC2 instance types are Free Tier eligible
	t.Run("EC2FreeTierCompliance", func(t *testing.T) {
		planStruct := terraform.InitAndPlanAndShowWithStruct(t, terraformOptions)

		for _, resource := range planStruct.PlannedValues.RootModule.Resources {
			if resource.Type == "aws_instance" {
				values := resource.Values.(map[string]interface{})
				instanceType := values["instance_type"].(string)
				
				// Ensure instance type is Free Tier eligible
				freeTierTypes := []string{"t2.micro", "t3.micro"}
				assert.Contains(t, freeTierTypes, instanceType, 
					"EC2 instance type should be Free Tier eligible")
			}
		}
	})

	// Test DynamoDB is configured for Free Tier
	t.Run("DynamoDBFreeTierCompliance", func(t *testing.T) {
		planStruct := terraform.InitAndPlanAndShowWithStruct(t, terraformOptions)

		for _, resource := range planStruct.PlannedValues.RootModule.Resources {
			if resource.Type == "aws_dynamodb_table" {
				values := resource.Values.(map[string]interface{})
				billingMode := values["billing_mode"].(string)
				
				if billingMode == "PROVISIONED" {
					// Check read/write capacity is within Free Tier limits
					readCapacity := values["read_capacity"].(float64)
					writeCapacity := values["write_capacity"].(float64)
					
					assert.LessOrEqual(t, readCapacity, float64(25), 
						"DynamoDB read capacity should be within Free Tier limit (25 RCU)")
					assert.LessOrEqual(t, writeCapacity, float64(25), 
						"DynamoDB write capacity should be within Free Tier limit (25 WCU)")
				}
			}
		}
	})

	// Test Lambda functions are configured for Free Tier
	t.Run("LambdaFreeTierCompliance", func(t *testing.T) {
		planStruct := terraform.InitAndPlanAndShowWithStruct(t, terraformOptions)

		for _, resource := range planStruct.PlannedValues.RootModule.Resources {
			if resource.Type == "aws_lambda_function" {
				values := resource.Values.(map[string]interface{})
				
				// Check memory allocation is reasonable for Free Tier
				memorySize := values["memory_size"].(float64)
				assert.LessOrEqual(t, memorySize, float64(512), 
					"Lambda memory should be reasonable for Free Tier usage")
				
				// Check timeout is reasonable
				timeout := values["timeout"].(float64)
				assert.LessOrEqual(t, timeout, float64(300), 
					"Lambda timeout should be reasonable for Free Tier usage")
			}
		}
	})

	// Test S3 bucket lifecycle policies for cost optimization
	t.Run("S3CostOptimization", func(t *testing.T) {
		planStruct := terraform.InitAndPlanAndShowWithStruct(t, terraformOptions)

		lifecyclePolicyFound := false
		for _, resource := range planStruct.PlannedValues.RootModule.Resources {
			if resource.Type == "aws_s3_bucket_lifecycle_configuration" {
				lifecyclePolicyFound = true
				values := resource.Values.(map[string]interface{})
				
				// Check that lifecycle rules exist
				rules := values["rule"].([]interface{})
				assert.NotEmpty(t, rules, "S3 bucket should have lifecycle rules for cost optimization")
			}
		}
		
		// Lifecycle policy is recommended but not required for Free Tier
		if !lifecyclePolicyFound {
			t.Log("Warning: No S3 lifecycle policy found. Consider adding one for cost optimization.")
		}
	})

	// Test that expensive resources are not being created
	t.Run("ExpensiveResourceCheck", func(t *testing.T) {
		planStruct := terraform.InitAndPlanAndShowWithStruct(t, terraformOptions)

		expensiveResources := []string{
			"aws_rds_instance",
			"aws_elasticsearch_domain",
			"aws_redshift_cluster",
			"aws_ecs_cluster",
			"aws_eks_cluster",
		}

		for _, resource := range planStruct.PlannedValues.RootModule.Resources {
			assert.NotContains(t, expensiveResources, resource.Type, 
				"Expensive resource types should not be used in Free Tier setup")
		}
	})

	// Test NAT Gateway usage (can be expensive)
	t.Run("NATGatewayCheck", func(t *testing.T) {
		planStruct := terraform.InitAndPlanAndShowWithStruct(t, terraformOptions)

		natGatewayCount := 0
		for _, resource := range planStruct.PlannedValues.RootModule.Resources {
			if resource.Type == "aws_nat_gateway" {
				natGatewayCount++
			}
		}

		// Warn if multiple NAT gateways are being created
		if natGatewayCount > 1 {
			t.Logf("Warning: %d NAT Gateways found. Consider using a single NAT Gateway or NAT instances for cost optimization", natGatewayCount)
		}
	})
}