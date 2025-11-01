import React, { createContext, useContext, useEffect, useState } from 'react'
import { wsService } from '../services/api'

interface WebSocketContextType {
  isConnected: boolean
  lastMessage: any
  subscribe: (event: string, callback: Function) => void
  unsubscribe: (event: string, callback: Function) => void
  send: (type: string, payload: any) => void
}

const WebSocketContext = createContext<WebSocketContextType | undefined>(undefined)

export function useWebSocket() {
  const context = useContext(WebSocketContext)
  if (context === undefined) {
    throw new Error('useWebSocket must be used within a WebSocketProvider')
  }
  return context
}

interface WebSocketProviderProps {
  children: React.ReactNode
}

export function WebSocketProvider({ children }: WebSocketProviderProps) {
  const [isConnected, setIsConnected] = useState(false)
  const [lastMessage, setLastMessage] = useState<any>(null)

  useEffect(() => {
    // Connect to WebSocket
    wsService.connect()

    // Subscribe to connection events
    wsService.subscribe('connection', (data) => {
      setIsConnected(data.status === 'connected')
      console.log('WebSocket connection status:', data.status)
    })

    // Subscribe to transaction updates
    wsService.subscribe('transaction_update', (data) => {
      setLastMessage({ type: 'transaction_update', data })
      console.log('Transaction update received:', data)
    })

    // Subscribe to compliance alerts
    wsService.subscribe('compliance_alert', (data) => {
      setLastMessage({ type: 'compliance_alert', data })
      console.log('Compliance alert received:', data)
    })

    // Subscribe to balance updates
    wsService.subscribe('balance_update', (data) => {
      setLastMessage({ type: 'balance_update', data })
      console.log('Balance update received:', data)
    })

    // Subscribe to payment updates
    wsService.subscribe('payment_update', (data) => {
      setLastMessage({ type: 'payment_update', data })
      console.log('Payment update received:', data)
    })

    // Subscribe to KYC status updates
    wsService.subscribe('kyc_update', (data) => {
      setLastMessage({ type: 'kyc_update', data })
      console.log('KYC update received:', data)
    })

    // Subscribe to system notifications
    wsService.subscribe('notification', (data) => {
      setLastMessage({ type: 'notification', data })
      console.log('Notification received:', data)
    })

    // Subscribe to error events
    wsService.subscribe('error', (data) => {
      setLastMessage({ type: 'error', data })
      console.error('WebSocket error:', data)
    })

    // Cleanup on unmount
    return () => {
      wsService.disconnect()
    }
  }, [])

  const subscribe = (event: string, callback: Function) => {
    wsService.subscribe(event, callback)
  }

  const unsubscribe = (event: string, callback: Function) => {
    wsService.unsubscribe(event, callback)
  }

  const send = (type: string, payload: any) => {
    wsService.send(type, payload)
  }

  const value: WebSocketContextType = {
    isConnected,
    lastMessage,
    subscribe,
    unsubscribe,
    send,
  }

  return (
    <WebSocketContext.Provider value={value}>
      {children}
    </WebSocketContext.Provider>
  )
}

// Utility hooks for specific WebSocket events
export function useTransactionUpdates() {
  const { subscribe, unsubscribe, lastMessage } = useWebSocket()
  const [updates, setUpdates] = useState<any[]>([])

  useEffect(() => {
    const handleUpdate = (data: any) => {
      setUpdates(prev => [data, ...prev].slice(0, 50)) // Keep last 50 updates
    }

    subscribe('transaction_update', handleUpdate)

    return () => {
      unsubscribe('transaction_update', handleUpdate)
    }
  }, [subscribe, unsubscribe])

  return updates
}

export function useComplianceAlerts() {
  const { subscribe, unsubscribe, lastMessage } = useWebSocket()
  const [alerts, setAlerts] = useState<any[]>([])

  useEffect(() => {
    const handleAlert = (data: any) => {
      setAlerts(prev => [data, ...prev].slice(0, 20)) // Keep last 20 alerts
    }

    subscribe('compliance_alert', handleAlert)

    return () => {
      unsubscribe('compliance_alert', handleAlert)
    }
  }, [subscribe, unsubscribe])

  return alerts
}

export function useBalanceUpdates() {
  const { subscribe, unsubscribe } = useWebSocket()
  const [balance, setBalance] = useState<string | null>(null)

  useEffect(() => {
    const handleBalanceUpdate = (data: any) => {
      setBalance(data.balance)
    }

    subscribe('balance_update', handleBalanceUpdate)

    return () => {
      unsubscribe('balance_update', handleBalanceUpdate)
    }
  }, [subscribe, unsubscribe])

  return balance
}

export function usePaymentUpdates() {
  const { subscribe, unsubscribe } = useWebSocket()
  const [payments, setPayments] = useState<any[]>([])

  useEffect(() => {
    const handlePaymentUpdate = (data: any) => {
      setPayments(prev => [data, ...prev].slice(0, 30)) // Keep last 30 payments
    }

    subscribe('payment_update', handlePaymentUpdate)

    return () => {
      unsubscribe('payment_update', handlePaymentUpdate)
    }
  }, [subscribe, unsubscribe])

  return payments
}
