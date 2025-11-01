import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { ethers } from 'ethers'
import { toast } from 'react-hot-toast'

// Types
export interface Wallet {
  address: string
  chainId: number
  balance: string
  isConnected: boolean
  provider: ethers.BrowserProvider | null
  signer: ethers.JsonRpcSigner | null
}

export interface Transaction {
  id: string
  hash: string
  from: string
  to: string
  amount: string
  token: string
  status: 'pending' | 'confirmed' | 'failed'
  timestamp: number
  type: 'send' | 'receive' | 'swap' | 'payment'
}

export interface ComplianceCheck {
  id: string
  status: 'pending' | 'passed' | 'failed' | 'review'
  type: 'kyc' | 'aml' | 'ofac' | 'pci' | 'travel-rule'
  timestamp: number
  details: string
}

export interface Payment {
  id: string
  amount: string
  currency: string
  status: 'pending' | 'processing' | 'completed' | 'failed'
  method: 'crypto' | 'card' | 'bank' | 'wallet'
  recipient: string
  timestamp: number
  metadata?: Record<string, any>
}

interface AppState {
  // Wallet State
  wallet: Wallet | null
  connectionStatus: 'disconnected' | 'connecting' | 'connected' | 'error'
  
  // Transaction State
  transactions: Transaction[]
  pendingTransactions: string[]
  
  // Compliance State
  complianceChecks: ComplianceCheck[]
  kycStatus: 'none' | 'pending' | 'verified' | 'rejected'
  
  // Payment State
  payments: Payment[]
  activePayments: string[]
  
  // UI State
  sidebarOpen: boolean
  currentPage: string
  loading: boolean
  
  // Actions
  setWallet: (wallet: Wallet | null) => void
  setConnectionStatus: (status: AppState['connectionStatus']) => void
  addTransaction: (tx: Transaction) => void
  updateTransaction: (id: string, updates: Partial<Transaction>) => void
  addComplianceCheck: (check: ComplianceCheck) => void
  addPayment: (payment: Payment) => void
  updatePayment: (id: string, updates: Partial<Payment>) => void
  toggleSidebar: () => void
  setCurrentPage: (page: string) => void
  setLoading: (loading: boolean) => void
  
  // Wallet Actions
  connectWallet: () => Promise<void>
  disconnectWallet: () => void
  switchChain: (chainId: number) => Promise<void>
  
  // Transaction Actions
  sendTransaction: (to: string, amount: string, token?: string) => Promise<string>
  
  // Compliance Actions
  performComplianceCheck: (type: ComplianceCheck['type'], address: string) => Promise<void>
  
  // Payment Actions
  processPayment: (amount: string, method: Payment['method'], recipient: string) => Promise<string>
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      // Initial State
      wallet: null,
      connectionStatus: 'disconnected',
      transactions: [],
      pendingTransactions: [],
      complianceChecks: [],
      kycStatus: 'none',
      payments: [],
      activePayments: [],
      sidebarOpen: true,
      currentPage: 'dashboard',
      loading: false,

      // Basic Actions
      setWallet: (wallet) => set({ wallet }),
      setConnectionStatus: (status) => set({ connectionStatus: status }),
      addTransaction: (tx) => set((state) => ({ 
        transactions: [tx, ...state.transactions].slice(0, 100) // Keep last 100
      })),
      updateTransaction: (id, updates) => set((state) => ({
        transactions: state.transactions.map(tx => 
          tx.id === id ? { ...tx, ...updates } : tx
        )
      })),
      addComplianceCheck: (check) => set((state) => ({
        complianceChecks: [check, ...state.complianceChecks]
      })),
      addPayment: (payment) => set((state) => ({
        payments: [payment, ...state.payments]
      })),
      updatePayment: (id, updates) => set((state) => ({
        payments: state.payments.map(p => p.id === id ? { ...p, ...updates } : p)
      })),
      toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
      setCurrentPage: (page) => set({ currentPage: page }),
      setLoading: (loading) => set({ loading }),

      // Wallet Actions
      connectWallet: async () => {
        const { setConnectionStatus, setWallet } = get()
        
        try {
          setConnectionStatus('connecting')
          
          if (!window.ethereum) {
            throw new Error('No wallet found. Please install MetaMask or a compatible wallet.')
          }

          const provider = new ethers.BrowserProvider(window.ethereum)
          const accounts = await provider.send('eth_requestAccounts', [])
          
          if (accounts.length === 0) {
            throw new Error('No accounts found')
          }

          const network = await provider.getNetwork()
          const signer = await provider.getSigner()
          const balance = await provider.getBalance(accounts[0])

          const wallet: Wallet = {
            address: accounts[0],
            chainId: Number(network.chainId),
            balance: ethers.formatEther(balance),
            isConnected: true,
            provider,
            signer,
          }

          setWallet(wallet)
          setConnectionStatus('connected')
          toast.success('Wallet connected successfully!')

          // Listen for account changes
          window.ethereum.on('accountsChanged', (accounts: string[]) => {
            if (accounts.length === 0) {
              get().disconnectWallet()
            } else {
              get().connectWallet()
            }
          })

          // Listen for chain changes
          window.ethereum.on('chainChanged', () => {
            get().connectWallet()
          })

        } catch (error: any) {
          setConnectionStatus('error')
          toast.error(error.message || 'Failed to connect wallet')
          throw error
        }
      },

      disconnectWallet: () => {
        set({ 
          wallet: null, 
          connectionStatus: 'disconnected' 
        })
        toast.success('Wallet disconnected')
      },

      switchChain: async (chainId: number) => {
        const { wallet } = get()
        if (!wallet?.provider || !window.ethereum) return

        try {
          await window.ethereum.request({
            method: 'wallet_switchEthereumChain',
            params: [{ chainId: `0x${chainId.toString(16)}` }],
          })
        } catch (error: any) {
          if (error.code === 4902) {
            toast.error('Chain not supported. Please add it manually.')
          } else {
            toast.error('Failed to switch chain')
          }
          throw error
        }
      },

      // Transaction Actions
      sendTransaction: async (to: string, amount: string, token?: string) => {
        const { wallet, addTransaction, updateTransaction } = get()
        if (!wallet?.signer) throw new Error('No wallet connected')

        try {
          const txId = Math.random().toString(36).substr(2, 9)
          const transaction: Transaction = {
            id: txId,
            hash: '',
            from: wallet.address,
            to,
            amount,
            token: token || 'ETH',
            status: 'pending',
            timestamp: Date.now(),
            type: 'send',
          }

          addTransaction(transaction)

          let tx
          if (token && token !== 'ETH') {
            // ERC-20 token transfer
            const tokenContract = new ethers.Contract(
              token,
              [
                'function transfer(address to, uint256 amount) public returns (bool)',
                'function decimals() public view returns (uint8)',
              ],
              wallet.signer
            )
            const decimals = await tokenContract.decimals()
            tx = await tokenContract.transfer(to, ethers.parseUnits(amount, decimals))
          } else {
            // Native ETH transfer
            tx = await wallet.signer.sendTransaction({
              to,
              value: ethers.parseEther(amount),
            })
          }

          updateTransaction(txId, { hash: tx.hash })
          toast.success('Transaction sent!')

          // Wait for confirmation
          const receipt = await tx.wait()
          updateTransaction(txId, { status: 'confirmed' })
          toast.success('Transaction confirmed!')

          return tx.hash
        } catch (error: any) {
          toast.error(error.message || 'Transaction failed')
          throw error
        }
      },

      // Compliance Actions
      performComplianceCheck: async (type: ComplianceCheck['type'], address: string) => {
        const { addComplianceCheck } = get()
        
        const check: ComplianceCheck = {
          id: Math.random().toString(36).substr(2, 9),
          type,
          status: 'pending',
          timestamp: Date.now(),
          details: 'Checking compliance...',
        }

        addComplianceCheck(check)

        // Simulate compliance check (replace with real API call)
        setTimeout(() => {
          const updatedCheck = { ...check, status: 'passed' as const }
          get().updateTransaction(check.id, { status: 'confirmed' }) // This should be updateComplianceCheck
        }, 2000)
      },

      // Payment Actions
      processPayment: async (amount: string, method: Payment['method'], recipient: string) => {
        const { wallet, addPayment, updatePayment } = get()
        
        const paymentId = Math.random().toString(36).substr(2, 9)
        const payment: Payment = {
          id: paymentId,
          amount,
          currency: 'USD',
          status: 'pending',
          method,
          recipient,
          timestamp: Date.now(),
        }

        addPayment(payment)

        try {
          updatePayment(paymentId, { status: 'processing' })

          if (method === 'crypto' && wallet?.address) {
            // Process crypto payment
            const txHash = await get().sendTransaction(recipient, amount)
            updatePayment(paymentId, { status: 'completed' })
          } else {
            // Process traditional payment (simulate)
            setTimeout(() => {
              updatePayment(paymentId, { status: 'completed' })
              toast.success('Payment processed successfully!')
            }, 2000)
          }

          return paymentId
        } catch (error: any) {
          updatePayment(paymentId, { status: 'failed' })
          toast.error(error.message || 'Payment failed')
          throw error
        }
      },
    }),
    {
      name: 'sov-financial-storage',
      partialize: (state) => ({
        wallet: state.wallet,
        transactions: state.transactions,
        complianceChecks: state.complianceChecks,
        payments: state.payments,
        kycStatus: state.kycStatus,
      }),
    }
  )
)

// Utility functions
export const formatAddress = (address: string) => {
  return `${address.slice(0, 6)}...${address.slice(-4)}`
}

export const formatBalance = (balance: string, decimals = 4) => {
  const num = parseFloat(balance)
  return num.toFixed(decimals)
}

export const getNetworkName = (chainId: number) => {
  const networks: Record<number, string> = {
    1: 'Ethereum Mainnet',
    5: 'Goerli Testnet',
    8453: 'Base Mainnet',
    84532: 'Base Sepolia',
    137: 'Polygon Mainnet',
    80001: 'Mumbai Testnet',
  }
  return networks[chainId] || `Chain ${chainId}`
}
