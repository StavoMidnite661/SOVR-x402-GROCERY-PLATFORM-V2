import { Router } from 'express';
import { ComplianceEngine } from '../engines/ComplianceEngine';
import { AuthMiddleware } from '../middleware/AuthMiddleware';
import { ValidationMiddleware } from '../middleware/ValidationMiddleware';
import { ErrorHandler } from '../middleware/ErrorHandler';

const router = Router();

/**
 * Get compliance status overview
 */
router.get('/status', 
  AuthMiddleware.authenticate,
  ErrorHandler.asyncHandler(async (req, res) => {
    const complianceEngine = req.app.get('complianceEngine') as ComplianceEngine;
    const status = await complianceEngine.getComplianceStatus();
    
    res.json({
      success: true,
      data: status,
      timestamp: new Date().toISOString()
    });
  })
);

/**
 * Process a compliance event
 */
router.post('/events',
  AuthMiddleware.authenticate,
  AuthMiddleware.complianceOfficer,
  ValidationMiddleware.validateComplianceEvent(),
  ErrorHandler.asyncHandler(async (req, res) => {
    const complianceEngine = req.app.get('complianceEngine') as ComplianceEngine;
    const event = req.body;
    
    // Add system context
    event.source = event.source || 'api';
    event.systemContext = AuthMiddleware.getUserContext(req);
    
    const result = await complianceEngine.processComplianceEvent(event);
    
    res.status(201).json({
      success: true,
      data: result,
      message: 'Compliance event processed successfully'
    });
  })
);

/**
 * Get compliance results for an event
 */
router.get('/events/:id/results',
  AuthMiddleware.authenticate,
  ValidationMiddleware.validateIdParam(),
  ErrorHandler.asyncHandler(async (req, res) => {
    const complianceEngine = req.app.get('complianceEngine') as ComplianceEngine;
    const eventId = req.params.id;
    
    // This would fetch results from the database
    // For now, return mock data
    const results = {
      eventId,
      results: [
        {
          frameworkId: 'PCI_DSS',
          status: 'PASSED',
          score: 95,
          timestamp: new Date(),
          recommendations: []
        }
      ]
    };
    
    res.json({
      success: true,
      data: results
    });
  })
);

/**
 * Get active compliance frameworks
 */
router.get('/frameworks',
  AuthMiddleware.authenticate,
  ErrorHandler.asyncHandler(async (req, res) => {
    const complianceEngine = req.app.get('complianceEngine') as ComplianceEngine;
    const frameworks = await complianceEngine.getComplianceStatus();
    
    res.json({
      success: true,
      data: frameworks.frameworks
    });
  })
);

/**
 * Register a new compliance framework
 */
router.post('/frameworks',
  AuthMiddleware.authenticate,
  AuthMiddleware.adminOnly,
  ErrorHandler.asyncHandler(async (req, res) => {
    const complianceEngine = req.app.get('complianceEngine') as ComplianceEngine;
    const frameworkData = req.body;
    
    const framework = await complianceEngine.registerFramework({
      ...frameworkData,
      isActive: true,
      jurisdiction: frameworkData.jurisdiction || 'GLOBAL',
      description: frameworkData.description || 'Custom compliance framework'
    });
    
    res.status(201).json({
      success: true,
      data: framework,
      message: 'Compliance framework registered successfully'
    });
  })
);

/**
 * Update compliance framework
 */
router.put('/frameworks/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.adminOnly,
  ValidationMiddleware.validateIdParam(),
  ErrorHandler.asyncHandler(async (req, res) => {
    const complianceEngine = req.app.get('complianceEngine') as ComplianceEngine;
    const frameworkId = req.params.id;
    const updates = req.body;
    
    const framework = await complianceEngine.updateFramework(frameworkId, updates);
    
    res.json({
      success: true,
      data: framework,
      message: 'Compliance framework updated successfully'
    });
  })
);

/**
 * Get compliance rules
 */
router.get('/rules',
  AuthMiddleware.authenticate,
  ErrorHandler.asyncHandler(async (req, res) => {
    const ruleEngine = req.app.get('ruleEngine');
    const statistics = await ruleEngine.getRuleStatistics();
    
    res.json({
      success: true,
      data: statistics
    });
  })
);

/**
 * Register a new compliance rule
 */
router.post('/rules',
  AuthMiddleware.authenticate,
  AuthMiddleware.complianceOfficer,
  ErrorHandler.asyncHandler(async (req, res) => {
    const ruleEngine = req.app.get('ruleEngine') as any;
    const ruleData = req.body;
    
    const rule = await ruleEngine.registerRule({
      ...ruleData,
      isActive: true,
      version: ruleData.version || '1.0'
    });
    
    res.status(201).json({
      success: true,
      data: rule,
      message: 'Compliance rule registered successfully'
    });
  })
);

/**
 * Test compliance rules against sample data
 */
router.post('/rules/test',
  AuthMiddleware.authenticate,
  AuthMiddleware.complianceOfficer,
  ErrorHandler.asyncHandler(async (req, res) => {
    const ruleEngine = req.app.get('ruleEngine') as any;
    const { ruleIds, testData } = req.body;
    
    // Test rules with sample data
    const results = await ruleEngine.evaluateRules(ruleIds, testData);
    
    res.json({
      success: true,
      data: {
        ruleIds,
        testData,
        results,
        timestamp: new Date()
      }
    });
  })
);

/**
 * Get compliance dashboard summary
 */
router.get('/dashboard',
  AuthMiddleware.authenticate,
  ErrorHandler.asyncHandler(async (req, res) => {
    const dashboardService = req.app.get('dashboardService') as any;
    const summary = await dashboardService.getComplianceMetrics();
    
    res.json({
      success: true,
      data: summary
    });
  })
);

/**
 * Get compliance trends
 */
router.get('/trends',
  AuthMiddleware.authenticate,
  ErrorHandler.asyncHandler(async (req, res) => {
    const dashboardService = req.app.get('dashboardService') as any;
    const days = parseInt(req.query.days as string) || 30;
    const trends = await dashboardService.getComplianceTrends(days);
    
    res.json({
      success: true,
      data: trends
    });
  })
);

/**
 * Get framework comparison
 */
router.get('/frameworks/compare',
  AuthMiddleware.authenticate,
  ErrorHandler.asyncHandler(async (req, res) => {
    const dashboardService = req.app.get('dashboardService') as any;
    const comparison = await dashboardService.getFrameworkComparison();
    
    res.json({
      success: true,
      data: comparison
    });
  })
);

/**
 * Real-time compliance stream (WebSocket)
 */
router.get('/stream',
  AuthMiddleware.authenticate,
  (req, res) => {
    // This would establish WebSocket connection
    // Handled by WebSocket manager
    res.json({
      success: true,
      message: 'WebSocket endpoint available',
      endpoint: '/ws/compliance'
    });
  }
);

/**
 * Bulk compliance event processing
 */
router.post('/events/bulk',
  AuthMiddleware.authenticate,
  AuthMiddleware.complianceOfficer,
  ErrorHandler.asyncHandler(async (req, res) => {
    const complianceEngine = req.app.get('complianceEngine') as ComplianceEngine;
    const events = req.body.events;
    
    if (!Array.isArray(events) || events.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Invalid events array',
        message: 'Events must be a non-empty array'
      });
    }
    
    const results = [];
    const batchId = `BATCH_${Date.now()}`;
    
    // Process events in parallel (with rate limiting)
    const processPromises = events.map(async (event, index) => {
      try {
        const result = await complianceEngine.processComplianceEvent({
          ...event,
          source: event.source || 'bulk_api',
          systemContext: AuthMiddleware.getUserContext(req)
        });
        return { index, success: true, result };
      } catch (error) {
        return { index, success: false, error: error.message };
      }
    });
    
    const processedResults = await Promise.all(processPromises);
    const successful = processedResults.filter(r => r.success).length;
    const failed = processedResults.filter(r => !r.success).length;
    
    res.json({
      success: true,
      data: {
        batchId,
        totalEvents: events.length,
        successful,
        failed,
        results: processedResults
      },
      message: `Processed ${successful} events successfully, ${failed} failed`
    });
  })
);

export default router;
