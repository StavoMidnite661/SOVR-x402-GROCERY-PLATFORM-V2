import axios, { AxiosInstance, AxiosResponse } from 'axios'
import { toast } from 'react-hot-toast'

// API Configuration
const API_BASE_URL = import.meta.env.VITE_API_GATEWAY_URL || 'http://localhost:3001'
const WEBSOCKET_URL = import.meta.env.VITE_WEBSOCKET_URL || 'ws://localhost:3001'

// Create axios instances for each service
const createApiClient = (baseURL: string): AxiosInstance => {
  const client = axios.create({
    baseURL,
    timeout: 30000,
    headers: {
      'Content-Type': 'application/json',
    },
  })

  // Request interceptor
  client.interceptors.request.use(
    (config) => {
      const token = localStorage.getItem('sov_jwt_token')
      if (token) {
        config.headers.Authorization = `Bearer ${token}`
      }
      return config
    },
    (error) => Promise.reject(error)
  )

  // Response interceptor
  client.interceptors.response.use(
    (response) => response,
    (error) => {
      const message = error.response?.data?.message || error.message || 'Request failed'
      
      if (error.response?.status === 401) {
        // Unauthorized - redirect to login
        window.location.href = '/login'
      } else if (error.response?.status === 429) {
        // Rate limited
        toast.error('Too many requests. Please try again later.')
      } else if (error.response?.status >= 500) {
        // Server error
        toast.error('Server error. Please try again later.')
      }
      
      return Promise.reject(error)
    }
  )

  return client
}

// Service clients
export const apiGateway = createApiClient(API_BASE_URL)
export const accountService = createApiClient(import.meta.env.VITE_ACCOUNT_SERVICE_URL || 'http://localhost:3002')
export const transactionService = createApiClient(import.meta.env.VITE_TRANSACTION_SERVICE_URL || 'http://localhost:3004')
export const walletService = createApiClient(import.meta.env.VITE_WALLET_SERVICE_URL || 'http://localhost:3003')
export const complianceService = createApiClient(import.meta.env.VITE_COMPLIANCE_SERVICE_URL || 'http://localhost:3005')

// WebSocket service
export class WebSocketService {
  private ws: WebSocket | null = null
  private listeners: Map<string, Function[]> = new Map()
  private reconnectAttempts = 0
  private maxReconnectAttempts = 5

  connect() {
    if (this.ws?.readyState === WebSocket.OPEN) return

    try {
      this.ws = new WebSocket(WEBSOCKET_URL)
      
      this.ws.onopen = () => {
        console.log('WebSocket connected')
        this.reconnectAttempts = 0
        this.emit('connection', { status: 'connected' })
      }

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          this.emit(data.type, data.payload)
        } catch (error) {
          console.error('WebSocket message parsing error:', error)
        }
      }

      this.ws.onclose = () => {
        console.log('WebSocket disconnected')
        this.emit('connection', { status: 'disconnected' })
        this.reconnect()
      }

      this.ws.onerror = (error) => {
        console.error('WebSocket error:', error)
        this.emit('error', error)
      }
    } catch (error) {
      console.error('WebSocket connection error:', error)
      this.reconnect()
    }
  }

  disconnect() {
    if (this.ws) {
      this.ws.close()
      this.ws = null
    }
  }

  private reconnect() {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++
      setTimeout(() => {
        console.log(`Reconnecting WebSocket... (attempt ${this.reconnectAttempts})`)
        this.connect()
      }, 1000 * this.reconnectAttempts)
    }
  }

  subscribe(event: string, callback: Function) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, [])
    }
    this.listeners.get(event)!.push(callback)
  }

  unsubscribe(event: string, callback: Function) {
    const listeners = this.listeners.get(event)
    if (listeners) {
      const index = listeners.indexOf(callback)
      if (index > -1) {
        listeners.splice(index, 1)
      }
    }
  }

  private emit(event: string, data: any) {
    const listeners = this.listeners.get(event)
    if (listeners) {
      listeners.forEach(callback => callback(data))
    }
  }

  send(type: string, payload: any) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }))
    }
  }
}

export const wsService = new WebSocketService()

// API Types
export interface ApiResponse<T = any> {
  success: boolean
  data?: T
  error?: string
  message?: string
}

export interface PaginatedResponse<T> extends ApiResponse<T[]> {
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

// Account Service API
export const accountApi = {
  // Get account information
  getAccount: async (address: string) => {
    const response = await accountService.get(`/api/accounts/${address}`)
    return response.data
  },

  // Get account balance
  getBalance: async (address: string, chainId?: number) => {
    const params = chainId ? { chainId } : {}
    const response = await accountService.get(`/api/accounts/${address}/balance`, { params })
    return response.data
  },

  // Get account history
  getHistory: async (address: string, page = 1, limit = 50) => {
    const response = await accountService.get(`/api/accounts/${address}/history`, {
      params: { page, limit }
    })
    return response.data
  },

  // Verify account
  verifyAccount: async (address: string) => {
    const response = await accountService.post(`/api/accounts/${address}/verify`)
    return response.data
  },

  // Update account settings
  updateSettings: async (address: string, settings: any) => {
    const response = await accountService.put(`/api/accounts/${address}/settings`, settings)
    return response.data
  }
}

// Transaction Service API
export const transactionApi = {
  // Create transaction
  createTransaction: async (txData: {
    from: string
    to: string
    amount: string
    token?: string
    type: string
    metadata?: Record<string, any>
  }) => {
    const response = await transactionService.post('/api/transactions', txData)
    return response.data
  },

  // Get transaction by ID
  getTransaction: async (id: string) => {
    const response = await transactionService.get(`/api/transactions/${id}`)
    return response.data
  },

  // Get transaction history
  getTransactions: async (params: {
    address?: string
    page?: number
    limit?: number
    status?: string
    type?: string
  } = {}) => {
    const response = await transactionService.get('/api/transactions', { params })
    return response.data
  },

  // Get transaction status
  getTransactionStatus: async (hash: string) => {
    const response = await transactionService.get(`/api/transactions/status/${hash}`)
    return response.data
  },

  // Cancel transaction
  cancelTransaction: async (id: string) => {
    const response = await transactionService.post(`/api/transactions/${id}/cancel`)
    return response.data
  },

  // Estimate gas
  estimateGas: async (txData: any) => {
    const response = await transactionService.post('/api/transactions/estimate-gas', txData)
    return response.data
  }
}

// Wallet Service API
export const walletApi = {
  // Get wallet information
  getWallet: async (address: string) => {
    const response = await walletService.get(`/api/wallets/${address}`)
    return response.data
  },

  // Get wallet tokens
  getTokens: async (address: string) => {
    const response = await walletService.get(`/api/wallets/${address}/tokens`)
    return response.data
  },

  // Get wallet NFTs
  getNFTs: async (address: string) => {
    const response = await walletService.get(`/api/wallets/${address}/nfts`)
    return response.data
  },

  // Import wallet
  importWallet: async (walletData: {
    privateKey?: string
    mnemonic?: string
    keystore?: any
  }) => {
    const response = await walletService.post('/api/wallets/import', walletData)
    return response.data
  },

  // Create wallet
  createWallet: async (password: string) => {
    const response = await walletService.post('/api/wallets/create', { password })
    return response.data
  },

  // Backup wallet
  backupWallet: async (address: string, password: string) => {
    const response = await walletService.post(`/api/wallets/${address}/backup`, { password })
    return response.data
  },

  // Rotate keys
  rotateKeys: async (address: string) => {
    const response = await walletService.post(`/api/wallets/${address}/rotate-keys`)
    return response.data
  }
}

// Compliance Service API
export const complianceApi = {
  // Perform compliance check
  checkCompliance: async (address: string, type: string) => {
    const response = await complianceService.post('/api/compliance/check', { address, type })
    return response.data
  },

  // Get compliance status
  getComplianceStatus: async (address: string) => {
    const response = await complianceService.get(`/api/compliance/status/${address}`)
    return response.data
  },

  // Submit KYC
  submitKYC: async (kycData: any) => {
    const response = await complianceService.post('/api/compliance/kyc', kycData)
    return response.data
  },

  // Get KYC status
  getKYCStatus: async (address: string) => {
    const response = await complianceService.get(`/api/compliance/kyc/status/${address}`)
    return response.data
  },

  // Validate transaction
  validateTransaction: async (txData: any) => {
    const response = await complianceService.post('/api/compliance/validate-transaction', txData)
    return response.data
  },

  // Get regulatory reports
  getReports: async (params: { type?: string; fromDate?: string; toDate?: string } = {}) => {
    const response = await complianceService.get('/api/compliance/reports', { params })
    return response.data
  },

  // Submit regulatory filing
  submitFiling: async (filingData: any) => {
    const response = await complianceService.post('/api/compliance/filings', filingData)
    return response.data
  }
}

// Payment Service API (if separate service exists)
export const paymentApi = {
  // Process payment
  processPayment: async (paymentData: {
    amount: string
    currency: string
    method: string
    recipient: string
    metadata?: Record<string, any>
  }) => {
    const response = await transactionService.post('/api/payments', paymentData)
    return response.data
  },

  // Get payment methods
  getPaymentMethods: async () => {
    const response = await transactionService.get('/api/payments/methods')
    return response.data
  },

  // Create virtual card
  createVirtualCard: async (cardData: {
    amount: string
    currency: string
    expiry?: string
  }) => {
    const response = await transactionService.post('/api/cards/create', cardData)
    return response.data
  },

  // Get payment history
  getPayments: async (params: { page?: number; limit?: number; status?: string } = {}) => {
    const response = await transactionService.get('/api/payments', { params })
    return response.data
  },

  // Refund payment
  refundPayment: async (paymentId: string, reason?: string) => {
    const response = await transactionService.post(`/api/payments/${paymentId}/refund`, { reason })
    return response.data
  }
}

// Integration API
export const integrationApi = {
  // E-commerce integrations
  getEcommercePlatforms: async () => {
    const response = await apiGateway.get('/api/integrations/ecommerce')
    return response.data
  },

  // Payment gateways
  getPaymentGateways: async () => {
    const response = await apiGateway.get('/api/integrations/payment-gateways')
    return response.data
  },

  // POS systems
  getPOSSystems: async () => {
    const response = await apiGateway.get('/api/integrations/pos')
    return response.data
  },

  // Get integration status
  getIntegrationStatus: async (integrationId: string) => {
    const response = await apiGateway.get(`/api/integrations/${integrationId}/status`)
    return response.data
  },

  // Setup integration
  setupIntegration: async (integrationId: string, config: any) => {
    const response = await apiGateway.post(`/api/integrations/${integrationId}/setup`, config)
    return response.data
  },

  // Test integration
  testIntegration: async (integrationId: string) => {
    const response = await apiGateway.post(`/api/integrations/${integrationId}/test`)
    return response.data
  }
}

// Analytics API
export const analyticsApi = {
  // Get dashboard metrics
  getDashboardMetrics: async (timeRange: string = '24h') => {
    const response = await apiGateway.get('/api/analytics/dashboard', {
      params: { timeRange }
    })
    return response.data
  },

  // Get transaction analytics
  getTransactionAnalytics: async (params: {
    timeRange?: string
    groupBy?: 'hour' | 'day' | 'week' | 'month'
  } = {}) => {
    const response = await apiGateway.get('/api/analytics/transactions', { params })
    return response.data
  },

  // Get compliance analytics
  getComplianceAnalytics: async () => {
    const response = await apiGateway.get('/api/analytics/compliance')
    return response.data
  }
}

// Error handling utility
export const handleApiError = (error: any) => {
  if (error.response) {
    // Server responded with error status
    const { status, data } = error.response
    const message = data.message || `HTTP ${status} Error`
    throw new Error(message)
  } else if (error.request) {
    // Network error
    throw new Error('Network error - please check your connection')
  } else {
    // Other error
    throw new Error(error.message || 'An unexpected error occurred')
  }
}

// Export services
// Note: Services are already exported above as individual exports
