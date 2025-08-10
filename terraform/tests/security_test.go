package test

import (
	"encoding/json"
	"testing"

	"github.com/gruntwork-io/terratest/modules/terraform"
	"github.com/stretchr/testify/assert"
)

func TestSecurityCompliance(t *testing.T) {
	t.Parallel()

	terraformOptions := &terraform.Options{
		TerraformDir: "../",
		Vars: map[string]interface{}{
			"project_name": "security-test",
			"environment":  "test",
		},
	}

	// Test security group rules
	t.Run("SecurityGroupRules", func(t *testing.T) {
		planStruct := terraform.InitAndPlanAndShowWithStruct(t, terraformOptions)

		// Check that security groups don't allow unrestricted access
		for _, resource := range planStruct.PlannedValues.RootModule.Resources {
			if resource.Type == "aws_security_group_rule" {
				values := resource.Values.(map[string]interface{})
				
				// Ensure no rules allow 0.0.0.0/0 for SSH (port 22)
				if values["from_port"] == float64(22) && values["to_port"] == float64(22) {
					cidrBlocks := values["cidr_blocks"].([]interface{})
					for _, cidr := range cidrBlocks {
						assert.NotEqual(t, "0.0.0.0/0", cidr, "SSH should not be open to the world")
					}
				}
			}
		}
	})

	// Test S3 bucket encryption
	t.Run("S3BucketEncryption", func(t *testing.T) {
		planStruct := terraform.InitAndPlanAndShowWithStruct(t, terraformOptions)

		s3BucketFound := false
		for _, resource := range planStruct.PlannedValues.RootModule.Resources {
			if resource.Type == "aws_s3_bucket_server_side_encryption_configuration" {
				s3BucketFound = true
				values := resource.Values.(map[string]interface{})
				
				// Check that encryption is enabled
				rules := values["rule"].([]interface{})
				assert.NotEmpty(t, rules, "S3 bucket should have encryption rules")
				
				for _, rule := range rules {
					ruleMap := rule.(map[string]interface{})
					applyServerSideEncryptionByDefault := ruleMap["apply_server_side_encryption_by_default"].([]interface{})
					assert.NotEmpty(t, applyServerSideEncryptionByDefault, "S3 bucket should have default encryption")
				}
			}
		}
		assert.True(t, s3BucketFound, "S3 bucket encryption configuration should exist")
	})

	// Test DynamoDB encryption
	t.Run("DynamoDBEncryption", func(t *testing.T) {
		planStruct := terraform.InitAndPlanAndShowWithStruct(t, terraformOptions)

		for _, resource := range planStruct.PlannedValues.RootModule.Resources {
			if resource.Type == "aws_dynamodb_table" {
				values := resource.Values.(map[string]interface{})
				
				// Check that encryption at rest is enabled
				serverSideEncryption := values["server_side_encryption"]
				if serverSideEncryption != nil {
					encryption := serverSideEncryption.([]interface{})
					if len(encryption) > 0 {
						encryptionMap := encryption[0].(map[string]interface{})
						assert.True(t, encryptionMap["enabled"].(bool), "DynamoDB encryption should be enabled")
					}
				}
			}
		}
	})

	// Test IAM policies follow least privilege
	t.Run("IAMLeastPrivilege", func(t *testing.T) {
		planStruct := terraform.InitAndPlanAndShowWithStruct(t, terraformOptions)

		for _, resource := range planStruct.PlannedValues.RootModule.Resources {
			if resource.Type == "aws_iam_policy" {
				values := resource.Values.(map[string]interface{})
				policyStr := values["policy"].(string)
				
				var policy map[string]interface{}
				err := json.Unmarshal([]byte(policyStr), &policy)
				assert.NoError(t, err)
				
				statements := policy["Statement"].([]interface{})
				for _, stmt := range statements {
					statement := stmt.(map[string]interface{})
					
					// Check that policies don't use wildcard resources with powerful actions
					if statement["Effect"] == "Allow" {
						resources := statement["Resource"]
						actions := statement["Action"]
						
						if resources == "*" {
							// If resource is *, actions should be limited
							actionList, ok := actions.([]interface{})
							if ok {
								for _, action := range actionList {
									actionStr := action.(string)
									assert.NotContains(t, actionStr, "*", "Wildcard actions with wildcard resources should be avoided")
								}
							}
						}
					}
				}
			}
		}
	})
}