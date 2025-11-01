/**
 * Settlement Engine Integration
 * Coordinates settlements with the central settlement engine
 */

import axios, { AxiosInstance, AxiosRequestConfig } from 'axios';
import {
  SettlementInfo,
  SettlementEngineConfig,
  PaymentResponse,
  RefundResponse,
  BalanceInfo
} from '../types';

export class SettlementEngineClient {
  private client: AxiosInstance;
  private config: SettlementEngineConfig;

  constructor(config: SettlementEngineConfig) {
    this.config = config;
    this.client = axios.create({
      baseURL: config.endpoint,
      timeout: config.timeout,
      headers: {
        'Authorization': `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json'
      }
    });

    this.setupInterceptors();
  }

  private setupInterceptors(): void {
    // Request interceptor
    this.client.interceptors.request.use(
      (config) => {
        console.log(`Settlement Engine Request: ${config.method?.toUpperCase()} ${config.url}`);
        return config;
      },
      (error) => {
        console.error('Settlement Engine Request Error:', error);
        return Promise.reject(error);
      }
    );

    // Response interceptor
    this.client.interceptors.response.use(
      (response) => {
        console.log(`Settlement Engine Response: ${response.status} ${response.config.url}`);
        return response;
      },
      (error) => {
        console.error('Settlement Engine Response Error:', error.response?.data || error.message);
        return Promise.reject(error);
      }
    );
  }

  /**
   * Register payment with settlement engine
   */
  async registerPayment(payment: PaymentResponse): Promise<void> {
    try {
      await this.client.post('/settlements/register-payment', {
        paymentId: payment.id,
        amount: payment.amount,
        currency: payment.currency,
        fees: payment.fees,
        netAmount: payment.netAmount,
        processedAt: payment.processedAt,
        gatewayResponse: payment.gatewayResponse
      });
    } catch (error) {
      console.error('Failed to register payment with settlement engine:', error);
      throw new Error(`Settlement registration failed: ${error.message}`);
    }
  }

  /**
   * Register refund with settlement engine
   */
  async registerRefund(refund: RefundResponse, originalPayment: PaymentResponse): Promise<void> {
    try {
      await this.client.post('/settlements/register-refund', {
        refundId: refund.id,
        paymentId: refund.paymentId,
        originalPaymentId: originalPayment.id,
        amount: refund.amount,
        currency: refund.currency,
        processedAt: refund.processedAt,
        netAmount: originalPayment.netAmount - refund.amount
      });
    } catch (error) {
      console.error('Failed to register refund with settlement engine:', error);
      throw new Error(`Refund settlement registration failed: ${error.message}`);
    }
  }

  /**
   * Request settlement of available balance
   */
  async requestSettlement(balanceInfo: BalanceInfo, settlementAmount: number): Promise<SettlementInfo> {
    try {
      const response = await this.client.post('/settlements/request', {
        currency: balanceInfo.currency,
        amount: settlementAmount,
        available: balanceInfo.available,
        pending: balanceInfo.pending,
        source: 'payment-gateway'
      });

      return {
        id: response.data.settlementId,
        status: response.data.status,
        amount: response.data.amount,
        currency: response.data.currency,
        scheduledDate: new Date(response.data.scheduledDate),
        processedDate: response.data.processedDate ? new Date(response.data.processedDate) : undefined,
        gatewaySettlementId: response.data.gatewaySettlementId
      };
    } catch (error) {
      console.error('Failed to request settlement:', error);
      throw new Error(`Settlement request failed: ${error.message}`);
    }
  }

  /**
   * Update settlement status
   */
  async updateSettlementStatus(settlementId: string, status: string, details?: any): Promise<void> {
    try {
      await this.client.patch(`/settlements/${settlementId}/status`, {
        status,
        details,
        updatedAt: new Date().toISOString()
      });
    } catch (error) {
      console.error('Failed to update settlement status:', error);
      throw new Error(`Settlement status update failed: ${error.message}`);
    }
  }

  /**
   * Get settlement queue status
   */
  async getSettlementQueue(): Promise<any[]> {
    try {
      const response = await this.client.get('/settlements/queue');
      return response.data;
    } catch (error) {
      console.error('Failed to get settlement queue:', error);
      throw new Error(`Failed to get settlement queue: ${error.message}`);
    }
  }

  /**
   * Retry failed settlement
   */
  async retrySettlement(settlementId: string): Promise<SettlementInfo> {
    try {
      const response = await this.client.post(`/settlements/${settlementId}/retry`);
      
      return {
        id: response.data.settlementId,
        status: response.data.status,
        amount: response.data.amount,
        currency: response.data.currency,
        scheduledDate: new Date(response.data.scheduledDate),
        processedDate: response.data.processedDate ? new Date(response.data.processedDate) : undefined,
        gatewaySettlementId: response.data.gatewaySettlementId
      };
    } catch (error) {
      console.error('Failed to retry settlement:', error);
      throw new Error(`Settlement retry failed: ${error.message}`);
    }
  }

  /**
   * Cancel pending settlement
   */
  async cancelSettlement(settlementId: string): Promise<void> {
    try {
      await this.client.post(`/settlements/${settlementId}/cancel`);
    } catch (error) {
      console.error('Failed to cancel settlement:', error);
      throw new Error(`Settlement cancellation failed: ${error.message}`);
    }
  }

  /**
   * Reconcile settlement amounts
   */
  async reconcileSettlement(gatewayAmount: number, settlementAmount: number, currency: string): Promise<boolean> {
    try {
      const response = await this.client.post('/settlements/reconcile', {
        gatewayAmount,
        settlementAmount,
        currency,
        reconciliationDate: new Date().toISOString()
      });

      return response.data.matches;
    } catch (error) {
      console.error('Failed to reconcile settlement:', error);
      throw new Error(`Settlement reconciliation failed: ${error.message}`);
    }
  }

  /**
   * Sync settlement data with gateway
   */
  async syncSettlementData(settlementId: string): Promise<any> {
    try {
      const response = await this.client.post(`/settlements/${settlementId}/sync`);
      return response.data;
    } catch (error) {
      console.error('Failed to sync settlement data:', error);
      throw new Error(`Settlement sync failed: ${error.message}`);
    }
  }

  /**
   * Generate settlement reports
   */
  async generateSettlementReport(startDate: Date, endDate: Date, currency?: string): Promise<any> {
    try {
      const params = new URLSearchParams({
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString()
      });
      
      if (currency) {
        params.append('currency', currency);
      }

      const response = await this.client.get(`/settlements/report?${params}`);
      return response.data;
    } catch (error) {
      console.error('Failed to generate settlement report:', error);
      throw new Error(`Settlement report generation failed: ${error.message}`);
    }
  }

  /**
   * Health check for settlement engine
   */
  async healthCheck(): Promise<{ healthy: boolean; latency?: number; error?: string }> {
    const start = Date.now();
    
    try {
      await this.client.get('/health');
      const latency = Date.now() - start;
      
      return {
        healthy: true,
        latency
      };
    } catch (error) {
      return {
        healthy: false,
        error: error.message
      };
    }
  }
}

export class SettlementCoordinator {
  private engineClient: SettlementEngineClient;
  private pendingSettlements: Map<string, SettlementInfo> = new Map();
  private retryQueue: Array<{ settlementId: string; retryCount: number; nextRetry: Date }> = [];

  constructor(config: SettlementEngineConfig) {
    this.engineClient = new SettlementEngineClient(config);
    this.startRetryProcessor();
  }

  /**
   * Coordinate automatic settlement based on thresholds
   */
  async autoSettle(
    balances: BalanceInfo[],
    minSettlementAmount: number = 10000, // $100 in cents
    maxWaitTime: number = 86400000 // 24 hours in milliseconds
  ): Promise<SettlementInfo[]> {
    const settlements: SettlementInfo[] = [];

    for (const balance of balances) {
      if (balance.available >= minSettlementAmount) {
        try {
          const settlement = await this.engineClient.requestSettlement(
            balance,
            balance.available
          );
          
          this.pendingSettlements.set(settlement.id, settlement);
          settlements.push(settlement);
        } catch (error) {
          console.error(`Auto settlement failed for ${balance.currency}:`, error);
          
          // Add to retry queue
          this.addToRetryQueue(`auto-settlement-${balance.currency}`, 0);
        }
      }
    }

    return settlements;
  }

  /**
   * Process manual settlement request
   */
  async processManualSettlement(
    paymentGatewayId: string,
    amount: number,
    currency: string
  ): Promise<SettlementInfo> {
    const balance: BalanceInfo = {
      currency,
      available: amount,
      pending: 0,
      reserved: 0,
      lastUpdated: new Date()
    };

    const settlement = await this.engineClient.requestSettlement(balance, amount);
    this.pendingSettlements.set(settlement.id, settlement);

    return settlement;
  }

  /**
   * Handle settlement completion webhook
   */
  async handleSettlementCompleted(settlementData: any): Promise<void> {
    const { settlementId, status, processedDate, gatewaySettlementId } = settlementData;

    if (this.pendingSettlements.has(settlementId)) {
      const settlement = this.pendingSettlements.get(settlementId)!;
      settlement.status = status;
      settlement.processedDate = processedDate ? new Date(processedDate) : undefined;
      settlement.gatewaySettlementId = gatewaySettlementId;

      await this.engineClient.updateSettlementStatus(settlementId, status, settlementData);

      // Remove from pending map if completed or failed
      if (status === 'settled' || status === 'failed') {
        this.pendingSettlements.delete(settlementId);
      }
    }
  }

  /**
   * Retry failed settlements
   */
  private startRetryProcessor(): void {
    setInterval(async () => {
      const now = new Date();
      const itemsToRetry = this.retryQueue.filter(
        item => item.nextRetry <= now && item.retryCount < 3
      );

      for (const item of itemsToRetry) {
        try {
          const settlement = this.pendingSettlements.get(item.settlementId);
          if (settlement) {
            await this.engineClient.retrySettlement(item.settlementId);
          }
          
          // Remove from retry queue on success
          this.removeFromRetryQueue(item.settlementId);
        } catch (error) {
          // Update retry count and schedule next retry
          this.updateRetryQueue(item.settlementId);
        }
      }
    }, 60000); // Check every minute
  }

  private addToRetryQueue(settlementId: string, retryCount: number): void {
    const nextRetry = new Date(Date.now() + Math.pow(2, retryCount) * 60000); // Exponential backoff
    this.retryQueue.push({
      settlementId,
      retryCount,
      nextRetry
    });
  }

  private removeFromRetryQueue(settlementId: string): void {
    this.retryQueue = this.retryQueue.filter(item => item.settlementId !== settlementId);
  }

  private updateRetryQueue(settlementId: string): void {
    const item = this.retryQueue.find(item => item.settlementId === settlementId);
    if (item) {
      item.retryCount++;
      const delay = Math.pow(2, item.retryCount) * 60000;
      item.nextRetry = new Date(Date.now() + delay);
    }
  }

  /**
   * Generate comprehensive settlement analytics
   */
  async generateAnalytics(startDate: Date, endDate: Date): Promise<any> {
    try {
      const report = await this.engineClient.generateSettlementReport(startDate, endDate);
      
      return {
        period: { startDate, endDate },
        totalSettlements: report.totalCount,
        totalVolume: report.totalVolume,
        totalFees: report.totalFees,
        averageSettlementTime: report.averageSettlementTime,
        successRate: report.successRate,
        byCurrency: report.byCurrency,
        trends: report.trends
      };
    } catch (error) {
      console.error('Failed to generate settlement analytics:', error);
      throw error;
    }
  }
}