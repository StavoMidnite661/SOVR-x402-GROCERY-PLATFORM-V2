import { Request, Response, NextFunction } from 'express';
import { AuditTrailManager } from '../auditing/AuditTrailManager';

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      sessionId?: string;
      auditTrailId?: string;
    }
  }
}

export class AuditMiddleware {
  private static auditTrailManager: AuditTrailManager;

  static initialize(auditTrailManager: AuditTrailManager) {
    this.auditTrailManager = auditTrailManager;
  }

  /**
   * Log all requests for audit trail
   */
  static async logRequest(req: Request, res: Response, next: NextFunction) {
    const startTime = Date.now();

    // Generate unique request ID
    const requestId = `REQ_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    req.requestId = requestId;

    // Log request details
    if (this.auditTrailManager) {
      try {
        const auditId = await this.auditTrailManager.createAuditEntry({
          action: 'HTTP_REQUEST',
          entityType: 'HTTP_REQUEST',
          entityId: requestId,
          userId: req.userId,
          sessionId: req.sessionId,
          ipAddress: req.ip || req.connection.remoteAddress,
          userAgent: req.get('User-Agent'),
          timestamp: new Date(),
          details: {
            method: req.method,
            url: req.url,
            headers: {
              'content-type': req.get('Content-Type'),
              'content-length': req.get('Content-Length'),
              'authorization': req.get('Authorization') ? 'Bearer [REDACTED]' : undefined
            },
            query: req.query,
            params: req.params
          },
          result: 'SUCCESS',
          metadata: {
            severity: 'LOW' as const,
            category: 'AUDIT',
            tags: ['http', 'request']
          }
        });

        req.auditTrailId = auditId;
      } catch (error) {
        console.error('Failed to create audit entry for request:', error);
      }
    }

    // Capture response
    const originalSend = res.send;
    res.send = function(data) {
      const duration = Date.now() - startTime;
      
      // Log response
      if (AuditMiddleware.auditTrailManager && req.auditTrailId) {
        try {
          AuditMiddleware.auditTrailManager.createAuditEntry({
            action: 'HTTP_RESPONSE',
            entityType: 'HTTP_RESPONSE',
            entityId: requestId,
            userId: req.userId,
            sessionId: req.sessionId,
            ipAddress: req.ip || req.connection.remoteAddress,
            timestamp: new Date(),
            details: {
              statusCode: res.statusCode,
              duration,
              contentType: res.get('Content-Type'),
              contentLength: res.get('Content-Length')
            },
            result: res.statusCode >= 400 ? 'FAILURE' : 'SUCCESS',
            metadata: {
              severity: res.statusCode >= 500 ? 'HIGH' : 'LOW' as const,
              category: 'AUDIT',
              tags: ['http', 'response']
            }
          });
        } catch (error) {
          console.error('Failed to create audit entry for response:', error);
        }
      }

      return originalSend.call(this, data);
    };

    next();
  }

  /**
   * Track business action for audit trail
   */
  static trackBusinessAction(entityType: string, action: string) {
    return async (req: Request, res: Response, next: NextFunction) => {
      const entityId = req.params.id || req.body.id || 'UNKNOWN';
      
      if (this.auditTrailManager) {
        try {
          await this.auditTrailManager.createAuditEntry({
            action: `BUSINESS_${action.toUpperCase()}`,
            entityType,
            entityId,
            userId: req.userId,
            sessionId: req.sessionId,
            ipAddress: req.ip || req.connection.remoteAddress,
            timestamp: new Date(),
            details: {
              requestData: {
                method: req.method,
                url: req.url,
                body: req.body,
                query: req.query,
                params: req.params
              },
              originalAuditId: req.auditTrailId
            },
            result: 'SUCCESS',
            metadata: {
              severity: 'MEDIUM' as const,
              category: 'BUSINESS_ACTION',
              tags: [entityType.toLowerCase(), action.toLowerCase()]
            }
          });
        } catch (error) {
          console.error('Failed to create business action audit entry:', error);
        }
      }

      next();
    };
  }

  /**
   * Track security events
   */
  static trackSecurityEvent(eventType: string, severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL') {
    return async (req: Request, res: Response, next: NextFunction) => {
      if (this.auditTrailManager) {
        try {
          await this.auditTrailManager.createAuditEntry({
            action: `SECURITY_${eventType.toUpperCase()}`,
            entityType: 'SECURITY_EVENT',
            entityId: req.ip || 'UNKNOWN_IP',
            userId: req.userId,
            sessionId: req.sessionId,
            ipAddress: req.ip || req.connection.remoteAddress,
            timestamp: new Date(),
            details: {
              eventType,
              severity,
              requestDetails: {
                method: req.method,
                url: req.url,
                userAgent: req.get('User-Agent'),
                headers: req.headers
              }
            },
            result: 'SUCCESS',
            metadata: {
              severity,
              category: 'SECURITY',
              tags: ['security', eventType.toLowerCase()]
            }
          });
        } catch (error) {
          console.error('Failed to create security event audit entry:', error);
        }
      }

      next();
    };
  }

  /**
   * Track compliance events
   */
  static trackComplianceEvent(eventType: string, framework: string, severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL') {
    return async (req: Request, res: Response, next: NextFunction) => {
      if (this.auditTrailManager) {
        try {
          await this.auditTrailManager.createAuditEntry({
            action: `COMPLIANCE_${eventType.toUpperCase()}`,
            entityType: 'COMPLIANCE_EVENT',
            entityId: `${framework}_${Date.now()}`,
            userId: req.userId,
            sessionId: req.sessionId,
            timestamp: new Date(),
            details: {
              eventType,
              framework,
              severity,
              complianceData: {
                framework,
                eventType,
                description: `Compliance ${eventType} event for ${framework}`
              }
            },
            result: 'SUCCESS',
            metadata: {
              severity,
              category: 'COMPLIANCE',
              tags: ['compliance', framework.toLowerCase(), eventType.toLowerCase()]
            }
          });
        } catch (error) {
          console.error('Failed to create compliance event audit entry:', error);
        }
      }

      next();
    };
  }

  /**
   * Track data access
   */
  static trackDataAccess(resourceType: string, action: 'READ' | 'WRITE' | 'DELETE') {
    return async (req: Request, res: Response, next: NextFunction) => {
      const resourceId = req.params.id || req.body.id || 'UNKNOWN';
      
      if (this.auditTrailManager) {
        try {
          await this.auditTrailManager.createAuditEntry({
            action: `DATA_${action}`,
            entityType: resourceType,
            entityId: resourceId,
            userId: req.userId,
            sessionId: req.sessionId,
            ipAddress: req.ip || req.connection.remoteAddress,
            timestamp: new Date(),
            details: {
              accessType: action,
              resourceType,
              resourceId,
              requestDetails: {
                method: req.method,
                url: req.url,
                query: req.query,
                body: action === 'WRITE' ? req.body : undefined
              }
            },
            result: 'SUCCESS',
            metadata: {
              severity: action === 'DELETE' ? 'HIGH' : 'MEDIUM' as const,
              category: 'DATA_ACCESS',
              tags: ['data', resourceType.toLowerCase(), action.toLowerCase()]
            }
          });
        } catch (error) {
          console.error('Failed to create data access audit entry:', error);
        }
      }

      next();
    };
  }
}
