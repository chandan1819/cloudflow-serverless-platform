const Joi = require('joi');

/**
 * Middleware factory for request validation
 * @param {Object} schema - Joi validation schema
 * @param {string} property - Request property to validate ('body', 'params', 'query')
 */
const validate = (schema, property = 'body') => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[property], {
      abortEarly: false,
      stripUnknown: true
    });

    if (error) {
      const errorDetails = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message,
        value: detail.context.value
      }));

      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Request validation failed',
          details: errorDetails
        },
        timestamp: new Date().toISOString()
      });
    }

    // Replace the original property with the validated and sanitized value
    req[property] = value;
    next();
  };
};

// Common validation schemas
const schemas = {
  fileId: Joi.object({
    id: Joi.string().uuid().required()
  }),
  
  pagination: Joi.object({
    page: Joi.number().integer().min(1).default(1),
    limit: Joi.number().integer().min(1).max(100).default(10)
  }),
  
  fileUpload: Joi.object({
    description: Joi.string().max(500).optional(),
    tags: Joi.array().items(Joi.string().max(50)).max(10).optional()
  }),
  
  processFile: Joi.object({
    processingType: Joi.string().valid('resize', 'extract', 'analyze').default('analyze'),
    options: Joi.object({
      width: Joi.number().integer().min(1).max(4000).when('processingType', {
        is: 'resize',
        then: Joi.required()
      }),
      height: Joi.number().integer().min(1).max(4000).when('processingType', {
        is: 'resize',
        then: Joi.required()
      }),
      quality: Joi.number().integer().min(1).max(100).default(80)
    }).optional()
  })
};

module.exports = {
  validate,
  schemas
};