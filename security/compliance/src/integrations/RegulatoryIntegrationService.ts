import { DatabaseManager } from '../database/DatabaseManager';
import { EventEmitter } from 'events';
import axios, { AxiosInstance } from 'axios';

export interface RegulatoryAPI {
  id: string;
  name: string;
  authority: string;
  endpoint: string;
  version: string;
  authentication: {
    type: 'API_KEY' | 'OAUTH2' | 'CERTIFICATE' | 'BASIC';
    credentials: any;
  };
  rateLimit: {
    requests: number;
    period: 'second' | 'minute' | 'hour' | 'day';
  };
  supportedOperations: Array<{
    name: string;
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    endpoint: string;
    requiredParams?: string[];
    responseFormat: 'JSON' | 'XML' | 'CSV';
  }>;
  isActive: boolean;
  lastSync?: Date;
  configuration: any;
}

export interface IntegrationLog {
  id: string;
  apiId: string;
  operation: string;
  status: 'SUCCESS' | 'FAILED' | 'TIMEOUT';
  requestTime: Date;
  responseTime?: Date;
  duration?: number;
  requestData?: any;
  responseData?: any;
  errorMessage?: string;
  retryCount: number;
}

export interface SyncJob {
  id: string;
  apiId: string;
  operation: string;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  scheduledAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  parameters: any;
  result?: any;
  errorMessage?: string;
  retryCount: number;
  maxRetries: number;
}

export class RegulatoryIntegrationService extends EventEmitter {
  private databaseManager: DatabaseManager;
  private apis: Map<string, RegulatoryAPI> = new Map();
  private apiClients: Map<string, AxiosInstance> = new Map();
  private syncJobs: Map<string, SyncJob> = new Map();
  private integrationLogs: Map<string, IntegrationLog[]> = new Map();
  private syncInterval: NodeJS.Timeout | null = null;

  constructor(databaseManager: DatabaseManager) {
    super();
    this.databaseManager = databaseManager;
  }

  async initialize(): Promise<void> {
    console.log('🔧 Initializing Regulatory Integration Service...');
    
    // Load regulatory APIs
    await this.loadRegulatoryAPIs();
    
    // Initialize API clients
    await this.initializeAPIClients();
    
    // Start synchronization scheduler
    this.startSyncScheduler();

    console.log('✅ Regulatory Integration Service initialized');
  }

  /**
   * Register a new regulatory API
   */
  async registerAPI(api: Omit<RegulatoryAPI, 'id'>): Promise<string> {
    const apiId = this.generateAPIId();
    const newAPI: RegulatoryAPI = {
      ...api,
      id: apiId,
      lastSync: undefined
    };

    this.apis.set(apiId, newAPI);
    await this.saveAPI(newAPI);
    await this.initializeAPIClient(newAPI);

    this.emit('apiRegistered', { apiId, name: api.name, authority: api.authority });
    
    return apiId;
  }

  /**
   * Perform data synchronization
   */
  async syncData(apiId: string, operation: string, parameters?: any): Promise<string> {
    const api = this.apis.get(apiId);
    if (!api) {
      throw new Error(`API ${apiId} not found`);
    }

    if (!api.isActive) {
      throw new Error(`API ${apiId} is not active`);
    }

    const jobId = this.generateJobId();
    const job: SyncJob = {
      id: jobId,
      apiId,
      operation,
      status: 'PENDING',
      scheduledAt: new Date(),
      parameters: parameters || {},
      retryCount: 0,
      maxRetries: 3
    };

    this.syncJobs.set(jobId, job);
    await this.saveSyncJob(job);

    // Start synchronization asynchronously
    this.processSyncJob(jobId);

    return jobId;
  }

  /**
   * Process synchronization job
   */
  private async processSyncJob(jobId: string): Promise<void> {
    const job = this.syncJobs.get(jobId);
    if (!job) return;

    const api = this.apis.get(job.apiId);
    if (!api) {
      await this.updateJobStatus(job, 'FAILED', 'API not found');
      return;
    }

    try {
      job.status = 'RUNNING';
      job.startedAt = new Date();
      await this.saveSyncJob(job);

      console.log(`🔄 Starting sync job ${jobId} for API ${api.name}`);

      // Find operation
      const operation = api.supportedOperations.find(op => op.name === job.operation);
      if (!operation) {
        throw new Error(`Operation ${job.operation} not supported by API ${api.name}`);
      }

      // Execute operation
      const result = await this.executeAPIOperation(api, operation, job.parameters);
      
      job.result = result;
      job.status = 'COMPLETED';
      job.completedAt = new Date();
      
      await this.saveSyncJob(job);
      await this.updateAPILastSync(api.id);

      this.emit('syncCompleted', { jobId, apiId: api.id, operation: job.operation, result });

      console.log(`✅ Sync job ${jobId} completed successfully`);

    } catch (error) {
      console.error(`❌ Sync job ${jobId} failed:`, error);
      
      job.retryCount++;
      
      if (job.retryCount < job.maxRetries) {
        // Retry after delay
        setTimeout(() => {
          this.processSyncJob(jobId);
        }, job.retryCount * 1000);
      } else {
        job.status = 'FAILED';
        job.completedAt = new Date();
        job.errorMessage = error.message;
        await this.saveSyncJob(job);

        this.emit('syncFailed', { jobId, apiId: api.id, error: error.message });
      }
    }
  }

  /**
   * Execute API operation
   */
  private async executeAPIOperation(
    api: RegulatoryAPI, 
    operation: any, 
    parameters: any
  ): Promise<any> {
    const client = this.apiClients.get(api.id);
    if (!client) {
      throw new Error(`API client not initialized for ${api.name}`);
    }

    const logId = this.generateLogId();
    const log: IntegrationLog = {
      id: logId,
      apiId: api.id,
      operation: operation.name,
      status: 'RUNNING',
      requestTime: new Date(),
      requestData: parameters,
      retryCount: 0
    };

    // Add to logs
    if (!this.integrationLogs.has(api.id)) {
      this.integrationLogs.set(api.id, []);
    }
    this.integrationLogs.get(api.id)!.unshift(log);

    try {
      let response;
      const startTime = Date.now();

      switch (operation.method) {
        case 'GET':
          response = await client.get(operation.endpoint, { params: parameters });
          break;
        
        case 'POST':
          response = await client.post(operation.endpoint, parameters);
          break;
        
        case 'PUT':
          response = await client.put(operation.endpoint, parameters);
          break;
        
        case 'DELETE':
          response = await client.delete(operation.endpoint, { data: parameters });
          break;
        
        default:
          throw new Error(`Unsupported HTTP method: ${operation.method}`);
      }

      const duration = Date.now() - startTime;
      
      // Update log
      log.status = 'SUCCESS';
      log.responseTime = new Date();
      log.duration = duration;
      log.responseData = response.data;

      this.emit('operationCompleted', { apiId: api.id, operation: operation.name, result: response.data });

      return this.transformResponse(response.data, operation.responseFormat);

    } catch (error) {
      log.status = 'FAILED';
      log.responseTime = new Date();
      log.errorMessage = error.message;

      this.emit('operationFailed', { apiId: api.id, operation: operation.name, error: error.message });
      
      throw error;
    }
  }

  /**
   * Transform API response to standardized format
   */
  private transformResponse(data: any, format: string): any {
    switch (format) {
      case 'JSON':
        return data;
      
      case 'XML':
        // Parse XML to JSON (simplified)
        return { xmlData: data, parsed: false }; // In real implementation, would use xml2js
      
      case 'CSV':
        // Parse CSV to JSON (simplified)
        return { csvData: data, parsed: false }; // In real implementation, would use csv-parser
      
      default:
        return data;
    }
  }

  /**
   * Load regulatory APIs from database
   */
  private async loadRegulatoryAPIs(): Promise<void> {
    // In real implementation, would load from database
    // For demo, create sample APIs
    const sampleAPIs = await this.createSampleAPIs();
    
    for (const api of sampleAPIs) {
      this.apis.set(api.id, api);
      await this.initializeAPIClient(api);
    }

    console.log(`📡 Loaded ${sampleAPIs.length} regulatory APIs`);
  }

  /**
   * Create sample regulatory APIs
   */
  private async createSampleAPIs(): Promise<RegulatoryAPI[]> {
    // FinCEN SAR API (US)
    const fincenAPI: RegulatoryAPI = {
      id: 'API_FINCEN_SAR',
      name: 'FinCEN SAR Filing API',
      authority: 'Financial Crimes Enforcement Network',
      endpoint: 'https://api.fincen.gov/sar/v1',
      version: '1.0',
      authentication: {
        type: 'API_KEY',
        credentials: { apiKey: '${FINCEN_API_KEY}' }
      },
      rateLimit: { requests: 1000, period: 'hour' },
      supportedOperations: [
        {
          name: 'SUBMIT_SAR',
          method: 'POST',
          endpoint: '/filing/sar',
          requiredParams: ['filingData'],
          responseFormat: 'JSON'
        },
        {
          name: 'GET_FILING_STATUS',
          method: 'GET',
          endpoint: '/filing/status/{id}',
          requiredParams: ['id'],
          responseFormat: 'JSON'
        }
      ],
      isActive: true,
      configuration: {
        timeout: 30000,
        retryAttempts: 3
      }
    };

    // ESMA MiCA API (EU)
    const esmaAPI: RegulatoryAPI = {
      id: 'API_ESMA_MICA',
      name: 'ESMA MiCA Compliance API',
      authority: 'European Securities and Markets Authority',
      endpoint: 'https://api.esma.europa.eu/mica/v1',
      version: '2.0',
      authentication: {
        type: 'OAUTH2',
        credentials: {
          clientId: '${ESMA_CLIENT_ID}',
          clientSecret: '${ESMA_CLIENT_SECRET}'
        }
      },
      rateLimit: { requests: 500, period: 'hour' },
      supportedOperations: [
        {
          name: 'SUBMIT_AUTHORIZATION',
          method: 'POST',
          endpoint: '/authorization/submit',
          requiredParams: ['authorizationData'],
          responseFormat: 'JSON'
        },
        {
          name: 'GET_WHITE_PAPER_STATUS',
          method: 'GET',
          endpoint: '/whitepaper/status/{id}',
          requiredParams: ['id'],
          responseFormat: 'JSON'
        },
        {
          name: 'SUBMIT_MARKET_ABUSE_REPORT',
          method: 'POST',
          endpoint: '/market-abuse/report',
          requiredParams: ['reportData'],
          responseFormat: 'JSON'
        }
      ],
      isActive: true,
      configuration: {
        timeout: 45000,
        retryAttempts: 3
      }
    };

    // PCI SSC Updates API
    const pciAPI: RegulatoryAPI = {
      id: 'API_PCI_SSC',
      name: 'PCI Security Standards Council API',
      authority: 'PCI Security Standards Council',
      endpoint: 'https://api.pcisecuritystandards.org/v1',
      version: '3.0',
      authentication: {
        type: 'API_KEY',
        credentials: { apiKey: '${PCI_API_KEY}' }
      },
      rateLimit: { requests: 200, period: 'hour' },
      supportedOperations: [
        {
          name: 'GET_COMPLIANCE_STATUS',
          method: 'GET',
          endpoint: '/compliance/status/{merchantId}',
          requiredParams: ['merchantId'],
          responseFormat: 'JSON'
        },
        {
          name: 'SUBMIT_QSA_REPORT',
          method: 'POST',
          endpoint: '/qsa/report',
          requiredParams: ['reportData'],
          responseFormat: 'JSON'
        }
      ],
      isActive: true,
      configuration: {
        timeout: 30000,
        retryAttempts: 2
      }
    };

    return [fincenAPI, esmaAPI, pciAPI];
  }

  /**
   * Initialize API clients
   */
  private async initializeAPIClients(): Promise<void> {
    for (const api of this.apis.values()) {
      await this.initializeAPIClient(api);
    }
  }

  /**
   * Initialize individual API client
   */
  private async initializeAPIClient(api: RegulatoryAPI): Promise<void> {
    const client = axios.create({
      baseURL: api.endpoint,
      timeout: api.configuration?.timeout || 30000,
      headers: {
        'User-Agent': 'ComplianceAuditSystem/1.0',
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      }
    });

    // Setup authentication
    await this.setupAuthentication(client, api);

    // Setup request interceptor for rate limiting and logging
    client.interceptors.request.use(
      (config) => {
        console.log(`📡 API Request: ${api.name} - ${config.method?.toUpperCase()} ${config.url}`);
        return config;
      },
      (error) => {
        console.error(`❌ API Request Error: ${api.name} -`, error);
        return Promise.reject(error);
      }
    );

    // Setup response interceptor for error handling
    client.interceptors.response.use(
      (response) => {
        console.log(`✅ API Response: ${api.name} - ${response.status} ${response.statusText}`);
        return response;
      },
      (error) => {
        console.error(`❌ API Response Error: ${api.name} -`, error.response?.status, error.response?.statusText);
        return Promise.reject(error);
      }
    );

    this.apiClients.set(api.id, client);
  }

  /**
   * Setup authentication for API client
   */
  private async setupAuthentication(client: AxiosInstance, api: RegulatoryAPI): Promise<void> {
    const auth = api.authentication;
    
    switch (auth.type) {
      case 'API_KEY':
        client.defaults.headers.common['Authorization'] = `Bearer ${auth.credentials.apiKey}`;
        break;
      
      case 'OAUTH2':
        // In real implementation, would handle OAuth2 flow
        // For demo, assume token is available
        client.defaults.headers.common['Authorization'] = `Bearer ${auth.credentials.accessToken}`;
        break;
      
      case 'BASIC':
        const credentials = Buffer.from(`${auth.credentials.username}:${auth.credentials.password}`).toString('base64');
        client.defaults.headers.common['Authorization'] = `Basic ${credentials}`;
        break;
      
      case 'CERTIFICATE':
        // In real implementation, would setup SSL certificate authentication
        break;
    }
  }

  /**
   * Start synchronization scheduler
   */
  private startSyncScheduler(): void {
    // Check for scheduled syncs every minute
    this.syncInterval = setInterval(async () => {
      await this.processScheduledSyncs();
    }, 60000);
  }

  /**
   * Process scheduled synchronizations
   */
  private async processScheduledSyncs(): Promise<void> {
    const now = new Date();
    
    for (const [jobId, job] of this.syncJobs.entries()) {
      if (job.status === 'PENDING' && job.scheduledAt <= now) {
        console.log(`⏰ Processing scheduled sync job: ${jobId}`);
        this.processSyncJob(jobId);
      }
    }
  }

  /**
   * Update API last sync timestamp
   */
  private async updateAPILastSync(apiId: string): Promise<void> {
    const api = this.apis.get(apiId);
    if (api) {
      api.lastSync = new Date();
      await this.saveAPI(api);
    }
  }

  /**
   * Update job status
   */
  private async updateJobStatus(job: SyncJob, status: SyncJob['status'], errorMessage?: string): Promise<void> {
    job.status = status;
    if (status === 'COMPLETED' || status === 'FAILED') {
      job.completedAt = new Date();
    }
    if (errorMessage) {
      job.errorMessage = errorMessage;
    }
    await this.saveSyncJob(job);
  }

  /**
   * Save API to database
   */
  private async saveAPI(api: RegulatoryAPI): Promise<void> {
    // In real implementation, would save to database
    console.log(`💾 Saving API: ${api.name}`);
  }

  /**
   * Save sync job to database
   */
  private async saveSyncJob(job: SyncJob): Promise<void> {
    // In real implementation, would save to database
    console.log(`💾 Saving sync job: ${job.id} (${job.status})`);
  }

  /**
   * Get API by ID
   */
  getAPI(apiId: string): RegulatoryAPI | null {
    return this.apis.get(apiId) || null;
  }

  /**
   * List all APIs
   */
  listAPIs(): RegulatoryAPI[] {
    return Array.from(this.apis.values());
  }

  /**
   * Get sync job status
   */
  getSyncJob(jobId: string): SyncJob | null {
    return this.syncJobs.get(jobId) || null;
  }

  /**
   * List sync jobs
   */
  listSyncJobs(filters?: any): SyncJob[] {
    let jobs = Array.from(this.syncJobs.values());

    if (filters?.status) {
      jobs = jobs.filter(j => j.status === filters.status);
    }

    if (filters?.apiId) {
      jobs = jobs.filter(j => j.apiId === filters.apiId);
    }

    return jobs.sort((a, b) => b.scheduledAt.getTime() - a.scheduledAt.getTime());
  }

  /**
   * Get integration logs
   */
  getIntegrationLogs(apiId: string, limit: number = 100): IntegrationLog[] {
    const logs = this.integrationLogs.get(apiId) || [];
    return logs.slice(0, limit);
  }

  /**
   * Test API connectivity
   */
  async testAPIConnection(apiId: string): Promise<{ success: boolean; responseTime?: number; error?: string }> {
    const api = this.apis.get(apiId);
    if (!api) {
      throw new Error(`API ${apiId} not found`);
    }

    const client = this.apiClients.get(apiId);
    if (!client) {
      throw new Error(`API client not initialized for ${api.name}`);
    }

    try {
      const startTime = Date.now();
      const response = await client.get('/health', { timeout: 10000 });
      const responseTime = Date.now() - startTime;

      return {
        success: true,
        responseTime
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get integration statistics
   */
  getIntegrationStatistics(): any {
    const apis = Array.from(this.apis.values());
    const activeAPIs = apis.filter(api => api.isActive).length;
    const recentJobs = Array.from(this.syncJobs.values())
      .filter(job => job.completedAt && 
        job.completedAt > new Date(Date.now() - 24 * 60 * 60 * 1000)); // Last 24 hours

    const successRate = recentJobs.length > 0 ? 
      (recentJobs.filter(job => job.status === 'COMPLETED').length / recentJobs.length) * 100 : 0;

    return {
      totalAPIs: apis.length,
      activeAPIs,
      totalSyncJobs: this.syncJobs.size,
      recentJobs: recentJobs.length,
      successRate: Math.round(successRate * 100) / 100,
      averageResponseTime: recentJobs.length > 0 ?
        recentJobs.reduce((sum, job) => sum + (job.duration || 0), 0) / recentJobs.length : 0,
      apisByAuthority: apis.reduce((acc, api) => {
        acc[api.authority] = (acc[api.authority] || 0) + 1;
        return acc;
      }, {} as Record<string, number>)
    };
  }

  /**
   * Schedule recurring sync
   */
  async scheduleRecurringSync(apiId: string, operation: string, interval: string, parameters?: any): Promise<string> {
    const scheduleId = this.generateScheduleId();
    
    // In real implementation, would use a job scheduler like node-cron
    console.log(`📅 Scheduled recurring sync: ${apiId} - ${operation} every ${interval}`);
    
    return scheduleId;
  }

  /**
   * Cancel scheduled sync
   */
  async cancelScheduledSync(scheduleId: string): Promise<void> {
    // In real implementation, would cancel the scheduled job
    console.log(`❌ Cancelled scheduled sync: ${scheduleId}`);
  }

  private generateAPIId(): string {
    return `API_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateJobId(): string {
    return `JOB_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateLogId(): string {
    return `LOG_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private generateScheduleId(): string {
    return `SCHEDULE_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Cleanup resources
   */
  async cleanup(): Promise<void> {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }

    this.removeAllListeners();
    this.apis.clear();
    this.apiClients.clear();
    this.syncJobs.clear();
    this.integrationLogs.clear();

    console.log('✅ Regulatory Integration Service cleaned up');
  }
}
