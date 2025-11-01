import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import compression from 'compression';
import morgan from 'morgan';
import dotenv from 'dotenv';

// Import core modules
import { ComplianceEngine } from './engines/ComplianceEngine';
import { AuditTrailManager } from './auditing/AuditTrailManager';
import { ComplianceMonitor } from './monitoring/ComplianceMonitor';
import { ReportingEngine } from './reporting/ReportingEngine';
import { DashboardService } from './dashboard/DashboardService';
import { WorkflowEngine } from './workflows/WorkflowEngine';
import { RiskAssessmentEngine } from './risk-assessment/RiskAssessmentEngine';
import { RegulatoryIntegrationService } from './integrations/RegulatoryIntegrationService';
import { DatabaseManager } from './database/DatabaseManager';
import { WebSocketManager } from './websocket/WebSocketManager';

// Import routes
import complianceRoutes from './routes/compliance';
import auditRoutes from './routes/audit';
import monitoringRoutes from './routes/monitoring';
import reportingRoutes from './routes/reporting';
import dashboardRoutes from './routes/dashboard';
import documentRoutes from './routes/documents';
import workflowRoutes from './routes/workflows';
import riskRoutes from './routes/risk';
import integrationRoutes from './routes/integrations';

// Import middleware
import { AuthMiddleware } from './middleware/AuthMiddleware';
import { ValidationMiddleware } from './middleware/ValidationMiddleware';
import { ErrorHandler } from './middleware/ErrorHandler';
import { AuditMiddleware } from './middleware/AuditMiddleware';

// Load environment variables
dotenv.config();

class ComplianceAuditSystem {
  private app: express.Application;
  private server: any;
  private io: SocketIOServer;
  private complianceEngine: ComplianceEngine;
  private auditTrailManager: AuditTrailManager;
  private complianceMonitor: ComplianceMonitor;
  private reportingEngine: ReportingEngine;
  private dashboardService: DashboardService;
  private workflowEngine: WorkflowEngine;
  private riskAssessmentEngine: RiskAssessmentEngine;
  private regulatoryIntegrationService: RegulatoryIntegrationService;
  private databaseManager: DatabaseManager;
  private webSocketManager: WebSocketManager;

  constructor() {
    this.app = express();
    this.server = createServer(this.app);
    this.io = new SocketIOServer(this.server, {
      cors: {
        origin: process.env.FRONTEND_URL || "http://localhost:3000",
        methods: ["GET", "POST"]
      }
    });

    // Initialize core services
    this.databaseManager = new DatabaseManager();
    this.auditTrailManager = new AuditTrailManager(this.databaseManager);
    this.complianceEngine = new ComplianceEngine(this.databaseManager, this.auditTrailManager);
    this.complianceMonitor = new ComplianceMonitor(this.complianceEngine, this.auditTrailManager);
    this.reportingEngine = new ReportingEngine(this.databaseManager, this.auditTrailManager);
    this.dashboardService = new DashboardService(this.complianceEngine, this.complianceMonitor);
    this.workflowEngine = new WorkflowEngine(this.databaseManager, this.auditTrailManager);
    this.riskAssessmentEngine = new RiskAssessmentEngine(this.databaseManager, this.auditTrailManager);
    this.regulatoryIntegrationService = new RegulatoryIntegrationService(this.databaseManager);
    this.webSocketManager = new WebSocketManager(this.io);

    this.setupMiddleware();
    this.setupRoutes();
    this.setupErrorHandling();
    this.initializeServices();
  }

  private setupMiddleware(): void {
    // Security middleware
    this.app.use(helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", "data:", "https:"],
          connectSrc: ["'self'", "ws:", "wss:"],
        },
      },
    }));

    // Rate limiting
    const limiter = rateLimit({
      windowMs: 15 * 60 * 1000, // 15 minutes
      max: 100, // limit each IP to 100 requests per windowMs
      message: 'Too many requests from this IP, please try again later.',
      standardHeaders: true,
      legacyHeaders: false,
    });

    this.app.use('/api/', limiter);

    // CORS
    this.app.use(cors({
      origin: process.env.FRONTEND_URL || "http://localhost:3000",
      credentials: true,
    }));

    // Body parsing and compression
    this.app.use(express.json({ limit: '50mb' }));
    this.app.use(express.urlencoded({ extended: true, limit: '50mb' }));
    this.app.use(compression());

    // Logging
    this.app.use(morgan('combined'));

    // Custom middleware
    this.app.use(AuditMiddleware.logRequest);
  }

  private setupRoutes(): void {
    // Health check
    this.app.get('/health', (req, res) => {
      res.status(200).json({
        status: 'healthy',
        timestamp: new Date().toISOString(),
        service: 'Compliance Audit System',
        version: '1.0.0'
      });
    });

    // API routes
    this.app.use('/api/compliance', complianceRoutes);
    this.app.use('/api/audit', auditRoutes);
    this.app.use('/api/monitoring', monitoringRoutes);
    this.app.use('/api/reporting', reportingRoutes);
    this.app.use('/api/dashboard', dashboardRoutes);
    this.app.use('/api/documents', documentRoutes);
    this.app.use('/api/workflows', workflowRoutes);
    this.app.use('/api/risk', riskRoutes);
    this.app.use('/api/integrations', integrationRoutes);

    // WebSocket connection handling
    this.webSocketManager.initialize();
  }

  private setupErrorHandling(): void {
    this.app.use(ErrorHandler.handle);
  }

  private async initializeServices(): Promise<void> {
    try {
      // Initialize database
      await this.databaseManager.initialize();
      console.log('✅ Database initialized');

      // Initialize audit trail system
      await this.auditTrailManager.initialize();
      console.log('✅ Audit trail system initialized');

      // Initialize compliance engine
      await this.complianceEngine.initialize();
      console.log('✅ Compliance engine initialized');

      // Initialize compliance monitoring
      await this.complianceMonitor.startMonitoring();
      console.log('✅ Compliance monitoring started');

      // Initialize reporting engine
      await this.reportingEngine.initialize();
      console.log('✅ Reporting engine initialized');

      // Initialize workflow engine
      await this.workflowEngine.initialize();
      console.log('✅ Workflow engine initialized');

      // Initialize risk assessment engine
      await this.riskAssessmentEngine.initialize();
      console.log('✅ Risk assessment engine initialized');

      // Initialize regulatory integrations
      await this.regulatoryIntegrationService.initialize();
      console.log('✅ Regulatory integration service initialized');

      console.log('🚀 All services initialized successfully');
    } catch (error) {
      console.error('❌ Failed to initialize services:', error);
      process.exit(1);
    }
  }

  public start(port: number = process.env.PORT || 8080): void {
    this.server.listen(port, () => {
      console.log(`🚀 Compliance Audit System server running on port ${port}`);
      console.log(`📊 Dashboard: http://localhost:${port}/dashboard`);
      console.log(`🔍 API Documentation: http://localhost:${port}/api-docs`);
    });

    // Graceful shutdown
    process.on('SIGTERM', this.gracefulShutdown.bind(this));
    process.on('SIGINT', this.gracefulShutdown.bind(this));
  }

  private async gracefulShutdown(): Promise<void> {
    console.log('🛑 Shutting down gracefully...');

    try {
      // Stop monitoring
      await this.complianceMonitor.stopMonitoring();
      
      // Close database connections
      await this.databaseManager.close();

      // Close server
      this.server.close(() => {
        console.log('✅ Server closed');
        process.exit(0);
      });
    } catch (error) {
      console.error('❌ Error during shutdown:', error);
      process.exit(1);
    }
  }
}

// Start the application
const complianceSystem = new ComplianceAuditSystem();
complianceSystem.start();

export default complianceSystem;
