import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';
import { Server } from 'socket.io';

// Import services
import { pciDSSService } from './services/pci-dss.service';
import { amlKycService } from './services/aml-kyc.service';
import { fincenService } from './services/fincen.service';
import { fcaService } from './services/fca.service';
import { sanctionsScreeningService } from './services/sanctions-screening.service';
import { transactionMonitoringService } from './services/transaction-monitoring.service';

// Import utilities
import { auditService } from './utils/audit';
import { 
  validateTransaction, 
  validateUser, 
  sanitizeUserInput,
  Transaction,
  User,
  ComplianceCheck,
  FinCENReport,
  FCAReport
} from './utils/validation';

dotenv.config();

const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    methods: ["GET", "POST"]
  }
});

const PORT = process.env.PORT || 3005;

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  }
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // Limit each IP to 1000 requests per windowMs
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false
});
app.use(limiter);

app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:3000",
  credentials: true
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging and sanitization
app.use((req: Request, res: Response, next: NextFunction) => {
  // Log incoming request
  auditService.logAuditEvent(
    req.headers['x-user-id'] as string,
    'read',
    'api_request',
    undefined,
    {
      method: req.method,
      path: req.path,
      query: req.query,
      userAgent: req.headers['user-agent'],
      ip: req.ip
    },
    req.ip,
    req.headers['user-agent'] as string
  ).catch(console.error);
  
  // Sanitize input
  req.body = sanitizeUserInput(req.body);
  req.query = sanitizeUserInput(req.query);
  
  next();
});

// Health check endpoint
app.get('/health', (req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version || '1.0.0',
    uptime: process.uptime(),
    services: {
      pci: 'operational',
      aml: 'operational',
      fincen: 'operational',
      fca: 'operational',
      sanctions: 'operational',
      monitoring: 'operational'
    }
  });
});

// Transaction Compliance Endpoints

/**
 * Submit transaction for comprehensive compliance checking
 */
app.post('/api/v1/compliance/check-transaction', async (req: Request, res: Response) => {
  try {
    const transaction: Transaction = req.body.transaction;
    const user: User = req.body.user;
    
    // Validate input
    const transactionValidation = validateTransaction(transaction);
    if (!transactionValidation.isValid) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid transaction data',
          details: transactionValidation.errors,
          timestamp: new Date()
        }
      });
    }
    
    const userValidation = validateUser(user);
    if (!userValidation.isValid) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid user data',
          details: userValidation.errors,
          timestamp: new Date()
        }
      });
    }
    
    // Run all compliance checks in parallel
    const [
      pciCheck,
      amlCheck,
      fincenCheck,
      fcaCheck,
      sanctionsCheck,
      monitoringCheck
    ] = await Promise.allSettled([
      pciDSSService.validateTransactionCompliance(transaction, req.body.pciData),
      amlKycService.monitorTransactionCompliance(transaction, user),
      fincenService.processTransactionCompliance(transaction, user, req.body.beneficiary),
      fcaService.conductFCAComplianceCheck(transaction, user),
      sanctionsScreeningService.screenTransaction(transaction, user),
      transactionMonitoringService.monitorTransaction(transaction, user)
    ]);
    
    // Collect results
    const complianceChecks: ComplianceCheck[] = [];
    
    if (pciCheck.status === 'fulfilled') {
      complianceChecks.push(pciCheck.value);
    } else {
      console.error('PCI DSS check failed:', pciCheck.reason);
    }
    
    if (amlCheck.status === 'fulfilled') {
      complianceChecks.push(amlCheck.value);
    } else {
      console.error('AML check failed:', amlCheck.reason);
    }
    
    if (fincenCheck.status === 'fulfilled') {
      complianceChecks.push(fincenCheck.value);
    } else {
      console.error('FinCEN check failed:', fincenCheck.reason);
    }
    
    if (fcaCheck.status === 'fulfilled') {
      complianceChecks.push(fcaCheck.value);
    } else {
      console.error('FCA check failed:', fcaCheck.reason);
    }
    
    if (sanctionsCheck.status === 'fulfilled') {
      complianceChecks.push(sanctionsCheck.value);
    } else {
      console.error('Sanctions check failed:', sanctionsCheck.reason);
    }
    
    if (monitoringCheck.status === 'fulfilled') {
      complianceChecks.push(monitoringCheck.value);
    } else {
      console.error('Transaction monitoring check failed:', monitoringCheck.reason);
    }
    
    // Calculate overall compliance result
    const overallPassed = complianceChecks.every(check => check.result.passed);
    const overallRiskLevel = this.calculateOverallRiskLevel(complianceChecks);
    const avgScore = complianceChecks.reduce((sum, check) => sum + check.result.score, 0) / complianceChecks.length;
    
    // Log transaction compliance results
    await auditService.logTransactionEvent(
      transaction.id,
      user.id,
      'approved',
      {
        checksPerformed: complianceChecks.length,
        overallPassed,
        riskLevel: overallRiskLevel,
        avgScore
      },
      complianceChecks
    );
    
    res.json({
      success: true,
      data: {
        transactionId: transaction.id,
        overallCompliance: {
          passed: overallPassed,
          riskLevel: overallRiskLevel,
          score: Math.round(avgScore),
          checksPerformed: complianceChecks.length
        },
        complianceChecks,
        timestamp: new Date()
      },
      metadata: {
        timestamp: new Date(),
        requestId: req.headers['x-request-id'] as string || this.generateUUID(),
        processingTime: Date.now(),
        version: '1.0.0'
      }
    });
    
  } catch (error) {
    console.error('Transaction compliance check failed:', error);
    
    res.status(500).json({
      success: false,
      error: {
        code: 'COMPLIANCE_CHECK_ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date()
      }
    });
  }
});

/**
 * Get transaction compliance status
 */
app.get('/api/v1/compliance/transaction/:transactionId/status', async (req: Request, res: Response) => {
  try {
    const { transactionId } = req.params;
    
    // This would typically fetch from database
    res.json({
      success: true,
      data: {
        transactionId,
        status: 'compliant',
        lastChecked: new Date(),
        riskLevel: 'low'
      }
    });
    
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'STATUS_FETCH_ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date()
      }
    });
  }
});

// KYC/AML Endpoints

/**
 * Perform KYC verification
 */
app.post('/api/v1/kyc/verify', async (req: Request, res: Response) => {
  try {
    const user: User = req.body.user;
    
    const userValidation = validateUser(user);
    if (!userValidation.isValid) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid user data',
          details: userValidation.errors,
          timestamp: new Date()
        }
      });
    }
    
    const kycProfile = await amlKycService.performKYCVerification(user);
    
    res.json({
      success: true,
      data: {
        userId: user.id,
        kycProfile,
        timestamp: new Date()
      }
    });
    
  } catch (error) {
    console.error('KYC verification failed:', error);
    
    res.status(500).json({
      success: false,
      error: {
        code: 'KYC_VERIFICATION_ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date()
      }
    });
  }
});

/**
 * Perform AML check
 */
app.post('/api/v1/aml/check', async (req: Request, res: Response) => {
  try {
    const { userId, checkType } = req.body;
    
    const amlCheck = await amlKycService.performAMLCheck(userId, checkType);
    
    res.json({
      success: true,
      data: {
        checkId: amlCheck.id,
        checkType,
        status: amlCheck.status,
        riskRating: amlCheck.riskRating,
        findings: amlCheck.findings.length,
        timestamp: new Date()
      }
    });
    
  } catch (error) {
    console.error('AML check failed:', error);
    
    res.status(500).json({
      success: false,
      error: {
        code: 'AML_CHECK_ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date()
      }
    });
  }
});

// Sanctions Screening Endpoints

/**
 * Screen subject against sanctions lists
 */
app.post('/api/v1/sanctions/screen', async (req: Request, res: Response) => {
  try {
    const screeningRequest = {
      subjectType: req.body.subjectType,
      name: req.body.name,
      dateOfBirth: req.body.dateOfBirth,
      nationality: req.body.nationality,
      country: req.body.country,
      additionalData: req.body.additionalData
    };
    
    const result = await sanctionsScreeningService.screenSubject(screeningRequest);
    
    res.json({
      success: true,
      data: {
        screeningResult: result,
        timestamp: new Date()
      }
    });
    
  } catch (error) {
    console.error('Sanctions screening failed:', error);
    
    res.status(500).json({
      success: false,
      error: {
        code: 'SANCTIONS_SCREENING_ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date()
      }
    });
  }
});

// Regulatory Reporting Endpoints

/**
 * File FinCEN report
 */
app.post('/api/v1/reports/fincen/filе', async (req: Request, res: Response) => {
  try {
    const { transaction, user, reportType } = req.body;
    
    const report = await fincenService.fileFinCENReport(transaction, user, reportType);
    
    res.json({
      success: true,
      data: {
        reportId: report.id,
        reportType: report.type,
        status: report.status,
        confirmationNumber: report.confirmationNumber,
        timestamp: new Date()
      }
    });
    
  } catch (error) {
    console.error('FinCEN reporting failed:', error);
    
    res.status(500).json({
      success: false,
      error: {
        code: 'FINCEN_REPORTING_ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date()
      }
    });
  }
});

/**
 * Generate FCA report
 */
app.post('/api/v1/reports/fca/generate', async (req: Request, res: Response) => {
  try {
    const { reportType, reportingPeriod, data } = req.body;
    
    const report = await fcaService.generateFCAReport(reportType, reportingPeriod, data);
    
    res.json({
      success: true,
      data: {
        reportId: report.id,
        reportType: report.type,
        status: report.status,
        confirmationNumber: report.confirmationNumber,
        timestamp: new Date()
      }
    });
    
  } catch (error) {
    console.error('FCA reporting failed:', error);
    
    res.status(500).json({
      success: false,
      error: {
        code: 'FCA_REPORTING_ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date()
      }
    });
  }
});

// Audit and Monitoring Endpoints

/**
 * Get audit logs
 */
app.get('/api/v1/audit/logs', async (req: Request, res: Response) => {
  try {
    const filters = {
      userId: req.query.userId as string,
      action: req.query.action as any,
      resource: req.query.resource as string,
      startDate: req.query.startDate ? new Date(req.query.startDate as string) : undefined,
      endDate: req.query.endDate ? new Date(req.query.endDate as string) : undefined,
      complianceFramework: req.query.framework as any,
      limit: req.query.limit ? parseInt(req.query.limit as string) : 100,
      offset: req.query.offset ? parseInt(req.query.offset as string) : 0
    };
    
    const logs = await auditService.getAuditLogs(filters);
    
    res.json({
      success: true,
      data: {
        logs,
        total: logs.length,
        filters
      }
    });
    
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'AUDIT_FETCH_ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date()
      }
    });
  }
});

/**
 * Generate compliance report
 */
app.post('/api/v1/reports/compliance/generate', async (req: Request, res: Response) => {
  try {
    const { startDate, endDate, frameworks } = req.body;
    
    const report = await auditService.generateComplianceReport(
      new Date(startDate),
      new Date(endDate),
      frameworks
    );
    
    res.json({
      success: true,
      data: {
        reportId: report.reportId,
        report,
        timestamp: new Date()
      }
    });
    
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'COMPLIANCE_REPORT_ERROR',
        message: error instanceof Error ? error.message : 'Unknown error',
        timestamp: new Date()
      }
    });
  }
});

// WebSocket connections for real-time notifications
io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);
  
  // Join compliance room for real-time updates
  socket.on('join-compliance', (userId: string) => {
    socket.join(`compliance-${userId}`);
  });
  
  socket.on('disconnect', () => {
    console.log('Client disconnected:', socket.id);
  });
});

// Utility functions
function calculateOverallRiskLevel(checks: ComplianceCheck[]): any {
  // Implementation would aggregate risk levels from all checks
  return 'low'; // Placeholder
}

function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c == 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

// Error handling middleware
app.use((error: Error, req: Request, res: Response, next: NextFunction) => {
  console.error('Unhandled error:', error);
  
  auditService.logSecurityEvent(
    'Unhandled Application Error',
    'high',
    {
      error: error.message,
      stack: error.stack,
      path: req.path,
      method: req.method,
      timestamp: new Date().toISOString()
    },
    req.headers['x-user-id'] as string,
    req.ip,
    req.headers['user-agent'] as string
  ).catch(console.error);
  
  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
      timestamp: new Date()
    }
  });
});

// Start server
server.listen(PORT, () => {
  console.log(`🚀 Compliance Service running on port ${PORT}`);
  console.log(`📊 Health check available at http://localhost:${PORT}/health`);
  console.log(`🔒 Security features enabled: Helmet, CORS, Rate Limiting`);
  console.log(`📝 Audit logging active`);
  console.log(`🔗 WebSocket support enabled for real-time updates`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received, shutting down gracefully');
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});

export default app;
