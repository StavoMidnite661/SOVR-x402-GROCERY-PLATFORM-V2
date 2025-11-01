import { Request, Response, NextFunction } from 'express';
import { body, param, query, validationResult } from 'express-validator';

export class ValidationMiddleware {
  /**
   * Handle validation results
   */
  static handleValidationErrors(req: Request, res: Response, next: NextFunction) {
    const errors = validationResult(req);
    
    if (!errors.isEmpty()) {
      return res.status(400).json({
        error: 'Validation failed',
        message: 'Request validation failed',
        details: errors.array().map(error => ({
          field: error.type === 'field' ? error.path : 'unknown',
          message: error.msg,
          value: error.type === 'field' ? error.value : undefined
        }))
      });
    }
    
    next();
  }

  /**
   * Validation rules for compliance events
   */
  static validateComplianceEvent() {
    return [
      body('type')
        .isString()
        .notEmpty()
        .withMessage('Event type is required'),
      body('source')
        .isString()
        .notEmpty()
        .withMessage('Source is required'),
      body('data')
        .isObject()
        .withMessage('Data must be an object'),
      body('riskLevel')
        .isIn(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
        .withMessage('Risk level must be LOW, MEDIUM, HIGH, or CRITICAL'),
      body('frameworks')
        .isArray({ min: 1 })
        .withMessage('At least one framework is required'),
      body('frameworks.*')
        .isIn(['PCI_DSS', 'AML', 'SOX', 'MICA'])
        .withMessage('Invalid framework'),
      this.handleValidationErrors
    ];
  }

  /**
   * Validation rules for workflow execution
   */
  static validateWorkflowExecution() {
    return [
      body('workflowId')
        .isString()
        .notEmpty()
        .withMessage('Workflow ID is required'),
      body('context')
        .optional()
        .isObject()
        .withMessage('Context must be an object'),
      this.handleValidationErrors
    ];
  }

  /**
   * Validation rules for risk assessment
   */
  static validateRiskAssessment() {
    return [
      body('name')
        .isString()
        .notEmpty()
        .withMessage('Assessment name is required'),
      body('framework')
        .isIn(['PCI_DSS', 'AML', 'SOX', 'MICA'])
        .withMessage('Invalid framework'),
      body('assessmentType')
        .isIn(['INITIAL', 'CONTINUOUS', 'TRIGGERED'])
        .withMessage('Invalid assessment type'),
      body('scope.entities')
        .isArray({ min: 1 })
        .withMessage('At least one entity is required'),
      body('scope.riskFactors')
        .isArray({ min: 1 })
        .withMessage('At least one risk factor is required'),
      body('scope.timeHorizon')
        .isInt({ min: 1, max: 3650 })
        .withMessage('Time horizon must be between 1 and 3650 days'),
      this.handleValidationErrors
    ];
  }

  /**
   * Validation rules for report generation
   */
  static validateReportGeneration() {
    return [
      body('templateId')
        .isString()
        .notEmpty()
        .withMessage('Template ID is required'),
      body('parameters.startDate')
        .optional()
        .isISO8601()
        .withMessage('Start date must be a valid ISO 8601 date'),
      body('parameters.endDate')
        .optional()
        .isISO8601()
        .withMessage('End date must be a valid ISO 8601 date'),
      body('parameters.format')
        .optional()
        .isIn(['JSON', 'XML', 'CSV', 'PDF', 'XBRL'])
        .withMessage('Invalid format'),
      this.handleValidationErrors
    ];
  }

  /**
   * Validation rules for regulatory API registration
   */
  static validateAPIRegistration() {
    return [
      body('name')
        .isString()
        .notEmpty()
        .withMessage('API name is required'),
      body('authority')
        .isString()
        .notEmpty()
        .withMessage('Regulatory authority is required'),
      body('endpoint')
        .isURL()
        .withMessage('Valid endpoint URL is required'),
      body('version')
        .isString()
        .notEmpty()
        .withMessage('API version is required'),
      body('authentication.type')
        .isIn(['API_KEY', 'OAUTH2', 'CERTIFICATE', 'BASIC'])
        .withMessage('Invalid authentication type'),
      body('supportedOperations')
        .isArray({ min: 1 })
        .withMessage('At least one operation is required'),
      this.handleValidationErrors
    ];
  }

  /**
   * Validation rules for dashboard widgets
   */
  static validateDashboardWidget() {
    return [
      body('name')
        .isString()
        .notEmpty()
        .withMessage('Widget name is required'),
      body('type')
        .isIn(['chart', 'metric', 'table', 'alert', 'status'])
        .withMessage('Invalid widget type'),
      body('position.x')
        .isInt({ min: 0 })
        .withMessage('X position must be non-negative integer'),
      body('position.y')
        .isInt({ min: 0 })
        .withMessage('Y position must be non-negative integer'),
      body('position.w')
        .isInt({ min: 1, max: 12 })
        .withMessage('Width must be between 1 and 12'),
      body('position.h')
        .isInt({ min: 1 })
        .withMessage('Height must be positive integer'),
      body('dataSource')
        .isString()
        .notEmpty()
        .withMessage('Data source is required'),
      body('refreshInterval')
        .isInt({ min: 5, max: 3600 })
        .withMessage('Refresh interval must be between 5 and 3600 seconds'),
      this.handleValidationErrors
    ];
  }

  /**
   * Validation rules for query parameters
   */
  static validateQueryParams() {
    return [
      query('limit')
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage('Limit must be between 1 and 100'),
      query('offset')
        .optional()
        .isInt({ min: 0 })
        .withMessage('Offset must be non-negative'),
      query('sortBy')
        .optional()
        .isString()
        .withMessage('Sort by must be a string'),
      query('sortOrder')
        .optional()
        .isIn(['asc', 'desc'])
        .withMessage('Sort order must be asc or desc'),
      query('startDate')
        .optional()
        .isISO8601()
        .withMessage('Start date must be valid ISO 8601 date'),
      query('endDate')
        .optional()
        .isISO8601()
        .withMessage('End date must be valid ISO 8601 date'),
      this.handleValidationErrors
    ];
  }

  /**
   * Validation rules for ID parameters
   */
  static validateIdParam() {
    return [
      param('id')
        .isString()
        .notEmpty()
        .matches(/^[A-Z0-9_]+$/i)
        .withMessage('ID must be alphanumeric with underscores'),
      this.handleValidationErrors
    ];
  }

  /**
   * Custom validation for date ranges
   */
  static validateDateRange(fieldName: string = 'dateRange') {
    return body(fieldName)
      .custom((value) => {
        if (!value || !value.start || !value.end) {
          throw new Error(`${fieldName} must have start and end properties`);
        }

        const start = new Date(value.start);
        const end = new Date(value.end);

        if (isNaN(start.getTime()) || isNaN(end.getTime())) {
          throw new Error(`${fieldName} contains invalid dates`);
        }

        if (start >= end) {
          throw new Error(`${fieldName} start must be before end`);
        }

        if (end.getTime() - start.getTime() > 365 * 24 * 60 * 60 * 1000) {
          throw new Error(`${fieldName} cannot exceed 1 year`);
        }

        return true;
      });
  }

  /**
   * Custom validation for framework filter
   */
  static validateFrameworkFilter() {
    return query('frameworks')
      .optional()
      .custom((value) => {
        if (typeof value === 'string') {
          const frameworks = value.split(',');
          const validFrameworks = ['PCI_DSS', 'AML', 'SOX', 'MICA'];
          
          for (const framework of frameworks) {
            if (!validFrameworks.includes(framework.trim())) {
              throw new Error(`Invalid framework: ${framework}`);
            }
          }
        } else if (Array.isArray(value)) {
          const validFrameworks = ['PCI_DSS', 'AML', 'SOX', 'MICA'];
          
          for (const framework of value) {
            if (!validFrameworks.includes(framework)) {
              throw new Error(`Invalid framework: ${framework}`);
            }
          }
        }

        return true;
      });
  }

  /**
   * Validation for file uploads
   */
  static validateFileUpload(allowedTypes: string[] = ['application/pdf', 'image/jpeg', 'image/png']) {
    return (req: Request, res: Response, next: NextFunction) => {
      if (!req.file) {
        return res.status(400).json({
          error: 'No file uploaded',
          message: 'File is required'
        });
      }

      if (!allowedTypes.includes(req.file.mimetype)) {
        return res.status(400).json({
          error: 'Invalid file type',
          message: `Allowed types: ${allowedTypes.join(', ')}`
        });
      }

      if (req.file.size > 10 * 1024 * 1024) { // 10MB limit
        return res.status(400).json({
          error: 'File too large',
          message: 'File size must be less than 10MB'
        });
      }

      next();
    };
  }

  /**
   * Sanitize input data
   */
  static sanitizeInput(req: Request, res: Response, next: NextFunction) {
    // Remove null bytes and control characters
    const sanitize = (obj: any): any => {
      if (typeof obj === 'string') {
        return obj.replace(/\u0000/g, '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
      } else if (Array.isArray(obj)) {
        return obj.map(sanitize);
      } else if (typeof obj === 'object' && obj !== null) {
        const sanitized: any = {};
        for (const [key, value] of Object.entries(obj)) {
          sanitized[key] = sanitize(value);
        }
        return sanitized;
      }
      return obj;
    };

    if (req.body) {
      req.body = sanitize(req.body);
    }
    if (req.query) {
      req.query = sanitize(req.query);
    }
    if (req.params) {
      req.params = sanitize(req.params);
    }

    next();
  }

  /**
   * Validate webhook signatures
   */
  static validateWebhookSignature(secret: string) {
    return (req: Request, res: Response, next: NextFunction) => {
      const signature = req.headers['x-webhook-signature'] as string;
      const payload = JSON.stringify(req.body);

      if (!signature) {
        return res.status(400).json({
          error: 'Missing webhook signature',
          message: 'Webhook signature is required'
        });
      }

      // In a real implementation, would verify the signature using HMAC
      // For demo purposes, just check if it exists
      if (signature.length < 10) {
        return res.status(401).json({
          error: 'Invalid webhook signature',
          message: 'Webhook signature verification failed'
        });
      }

      next();
    };
  }
}
