import { Router, Request, Response } from 'express';
import { body, param, query } from 'express-validator';
import { validationMiddleware } from '../middleware/validation';
import { complianceService } from '../services/compliance.service';
import { logger } from '../database/logger';
import { AMLStatus } from '../types';

const router = Router();

/**
 * @swagger
 * /api/compliance/aml-check:
 *   post:
 *     summary: Perform AML check for a user
 *     tags: [Compliance]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *             properties:
 *               userId:
 *                 type: string
 *                 description: User ID to check
 *               amount:
 *                 type: string
 *                 description: Amount being transacted (optional, for enhanced screening)
 *     responses:
 *       200:
 *         description: AML check completed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     status:
 *                       type: string
 *                       enum: [CLEAR, FLAGGED, UNDER_REVIEW, BLOCKED]
 *                     riskScore:
 *                       type: number
 */
router.post('/aml-check',
  [
    body('userId').isUUID().withMessage('Valid user ID is required'),
    body('amount').optional().isNumeric().withMessage('Amount must be numeric'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const { userId, amount } = req.body;
      const status = await complianceService.checkAML(userId, amount);
      
      res.json({
        success: true,
        data: {
          status,
          userId,
          amount
        }
      });
    } catch (error) {
      logger.error('AML check failed', {
        userId: req.body.userId,
        amount: req.body.amount,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

/**
 * @swagger
 * /api/compliance/sanctions-screening:
 *   post:
 *     summary: Perform sanctions screening for a user
 *     tags: [Compliance]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *             properties:
 *               userId:
 *                 type: string
 *                 description: User ID to screen
 *     responses:
 *       200:
 *         description: Sanctions screening completed
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     cleared:
 *                       type: boolean
 *                     userId:
 *                       type: string
 */
router.post('/sanctions-screening',
  [
    body('userId').isUUID().withMessage('Valid user ID is required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const { userId } = req.body;
      const cleared = await complianceService.performSanctionsScreening(userId);
      
      res.json({
        success: true,
        data: {
          cleared,
          userId
        }
      });
    } catch (error) {
      logger.error('Sanctions screening failed', {
        userId: req.body.userId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

/**
 * @swagger
 * /api/compliance/travel-rule-check:
 *   post:
 *     summary: Check Travel Rule compliance for cross-border transaction
 *     tags: [Compliance]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - amount
 *               - fromCountry
 *               - toCountry
 *             properties:
 *               userId:
 *                 type: string
 *                 description: User ID
 *               amount:
 *                 type: string
 *                 description: Transaction amount
 *               fromCountry:
 *                 type: string
 *                 description: Origin country code
 *               toCountry:
 *                 type: string
 *                 description: Destination country code
 *     responses:
 *       200:
 *         description: Travel Rule compliance check completed
 */
router.post('/travel-rule-check',
  [
    body('userId').isUUID().withMessage('Valid user ID is required'),
    body('amount').isNumeric().withMessage('Amount must be numeric'),
    body('fromCountry').isLength({ min: 2, max: 3 }).withMessage('Valid country code required'),
    body('toCountry').isLength({ min: 2, max: 3 }).withMessage('Valid country code required'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const { userId, amount, fromCountry, toCountry } = req.body;
      const compliant = await complianceService.getTravelRuleCompliance(
        amount,
        fromCountry,
        toCountry,
        userId
      );
      
      res.json({
        success: true,
        data: {
          compliant,
          userId,
          amount,
          fromCountry,
          toCountry
        }
      });
    } catch (error) {
      logger.error('Travel Rule compliance check failed', {
        userId: req.body.userId,
        amount: req.body.amount,
        fromCountry: req.body.fromCountry,
        toCountry: req.body.toCountry,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

/**
 * @swagger
 * /api/compliance/risk-score:
 *   post:
 *     summary: Update user risk score
 *     tags: [Compliance]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - riskScore
 *             properties:
 *               userId:
 *                 type: string
 *                 description: User ID
 *               riskScore:
 *                 type: number
 *                 minimum: 0
 *                 maximum: 100
 *                 description: Risk score (0-100)
 *     responses:
 *       200:
 *         description: Risk score updated successfully
 */
router.post('/risk-score',
  [
    body('userId').isUUID().withMessage('Valid user ID is required'),
    body('riskScore').isFloat({ min: 0, max: 100 }).withMessage('Risk score must be between 0 and 100'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const { userId, riskScore } = req.body;
      await complianceService.updateRiskScore(userId, riskScore);
      
      res.json({
        success: true,
        message: 'Risk score updated successfully',
        data: {
          userId,
          riskScore
        }
      });
    } catch (error) {
      logger.error('Update risk score failed', {
        userId: req.body.userId,
        riskScore: req.body.riskScore,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

/**
 * @swagger
 * /api/compliance/comprehensive-check:
 *   post:
 *     summary: Perform comprehensive compliance check
 *     tags: [Compliance]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - userId
 *               - operation
 *             properties:
 *               userId:
 *                 type: string
 *                 description: User ID
 *               operation:
 *                 type: string
 *                 enum: [ACCOUNT_CREATION, TRANSFER, WITHDRAWAL, DEPOSIT]
 *                 description: Operation being performed
 *               amount:
 *                 type: string
 *                 description: Transaction amount (optional)
 *     responses:
 *       200:
 *         description: Comprehensive compliance check completed
 */
router.post('/comprehensive-check',
  [
    body('userId').isUUID().withMessage('Valid user ID is required'),
    body('operation').isIn(['ACCOUNT_CREATION', 'TRANSFER', 'WITHDRAWAL', 'DEPOSIT'])
      .withMessage('Invalid operation'),
    body('amount').optional().isNumeric().withMessage('Amount must be numeric'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const { userId, operation, amount } = req.body;
      const result = await complianceService.performComprehensiveComplianceCheck(
        userId,
        operation,
        amount
      );
      
      res.json({
        success: true,
        data: result
      });
    } catch (error) {
      logger.error('Comprehensive compliance check failed', {
        userId: req.body.userId,
        operation: req.body.operation,
        amount: req.body.amount,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

/**
 * @swagger
 * /api/compliance/report/{userId}:
 *   get:
 *     summary: Generate compliance report for a user
 *     tags: [Compliance]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: User ID
 *       - in: query
 *         name: startDate
 *         schema:
 *           type: string
 *           format: date
 *         description: Start date for report period
 *       - in: query
 *         name: endDate
 *         schema:
 *           type: string
 *           format: date
 *         description: End date for report period
 *     responses:
 *       200:
 *         description: Compliance report generated
 */
router.get('/report/:userId',
  [
    param('userId').isUUID().withMessage('Valid user ID is required'),
    query('startDate').optional().isISO8601().withMessage('Start date must be valid ISO8601 date'),
    query('endDate').optional().isISO8601().withMessage('End date must be valid ISO8601 date'),
    validationMiddleware
  ],
  async (req: Request, res: Response) => {
    try {
      const { userId } = req.params;
      const startDate = req.query.startDate ? new Date(req.query.startDate as string) : undefined;
      const endDate = req.query.endDate ? new Date(req.query.endDate as string) : undefined;
      
      const report = await complianceService.generateComplianceReport(userId, startDate, endDate);
      
      res.json({
        success: true,
        data: report
      });
    } catch (error) {
      logger.error('Generate compliance report failed', {
        userId: req.params.userId,
        startDate: req.query.startDate,
        endDate: req.query.endDate,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      res.status(error instanceof Error && error.statusCode ? error.statusCode : 500).json({
        success: false,
        error: error instanceof Error ? error.message : 'Internal server error'
      });
    }
  }
);

export { router as complianceRoutes };
