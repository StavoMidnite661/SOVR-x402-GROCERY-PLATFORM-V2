import React, { useState } from 'react'
import { 
  ShoppingCartIcon,
  PlusIcon,
  QrCodeIcon,
  BanknotesIcon,
  DevicePhoneMobileIcon,
  ShieldCheckIcon,
  ClockIcon,
  CheckCircleIcon,
  XCircleIcon,
  CubeIcon,
  TruckIcon,
  CreditCardIcon
} from '@heroicons/react/24/outline'
import { useAppStore } from '../store/appStore'
import { useWallet } from '../contexts/WalletContext'
import { cn } from '../lib/utils'

const paymentMethods = [
  { id: 'x402', name: 'x402 USDC', icon: BanknotesIcon, color: 'blue', description: 'Fast & fee-free payments' },
  { id: 'usdc', name: 'USDC', icon: BanknotesIcon, color: 'green', description: 'Stablecoin payments' },
  { id: 'eth', name: 'Ethereum', icon: BanknotesIcon, color: 'purple', description: 'ETH payments' },
  { id: 'saved', name: 'Saved Cards', icon: CreditCardIcon, color: 'orange', description: 'Bank cards (fallback)' },
]

const recentGroceryPayments = [
  {
    id: '1',
    store: 'InstaCart • Whole Foods',
    amount: 67.50,
    status: 'completed',
    method: 'x402',
    orderId: 'IC20250120001',
    date: '2025-01-20',
    category: 'produce'
  },
  {
    id: '2',
    store: 'InstaCart • Safeway',
    amount: 43.25,
    status: 'completed',
    method: 'x402',
    orderId: 'IC20250119002',
    date: '2025-01-19',
    category: 'pantry'
  },
  {
    id: '3',
    store: 'InstaCart • Trader Joes',
    amount: 89.15,
    status: 'processing',
    method: 'usdc',
    orderId: 'IC20250118003',
    date: '2025-01-18',
    category: 'frozen'
  },
  {
    id: '4',
    store: 'InstaCart • Costco',
    amount: 156.80,
    status: 'completed',
    method: 'x402',
    orderId: 'IC20250117004',
    date: '2025-01-17',
    category: 'dairy'
  }
]

export default function Payments() {
  const { wallet } = useAppStore()
  const { sendTransaction } = useWallet()
  const [selectedMethod, setSelectedMethod] = useState('crypto')
  const [amount, setAmount] = useState('')
  const [recipient, setRecipient] = useState('')
  const [description, setDescription] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)

  const handleSendPayment = async () => {
    if (!wallet || !amount || !recipient) return

    try {
      setIsProcessing(true)
      const txHash = await sendTransaction(recipient, amount)
      // Handle successful payment
      console.log('Payment sent:', txHash)
    } catch (error) {
      console.error('Payment failed:', error)
    } finally {
      setIsProcessing(false)
    }
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircleIcon className="w-5 h-5 text-green-600" />
      case 'pending':
        return <ClockIcon className="w-5 h-5 text-yellow-600" />
      case 'failed':
        return <XCircleIcon className="w-5 h-5 text-red-600" />
      default:
        return <ClockIcon className="w-5 h-5 text-gray-600" />
    }
  }

  const getStatusBadge = (status: string) => {
    const baseClasses = "px-2 py-1 rounded-full text-xs font-medium"
    switch (status) {
      case 'completed':
        return cn(baseClasses, "bg-green-100 text-green-800")
      case 'pending':
        return cn(baseClasses, "bg-yellow-100 text-yellow-800")
      case 'failed':
        return cn(baseClasses, "bg-red-100 text-red-800")
      default:
        return cn(baseClasses, "bg-gray-100 text-gray-800")
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">x402 Grocery Payments</h1>
          <p className="text-gray-600 mt-1">Pay for InstaCart orders with blockchain payments</p>
        </div>
        <div className="flex items-center space-x-3">
          <button className="flex items-center space-x-2 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
            <QrCodeIcon className="w-4 h-4" />
            <span>Payment QR</span>
          </button>
          <button className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            <PlusIcon className="w-4 h-4" />
            <span>New InstaCart Order</span>
          </button>
        </div>
      </div>

      {/* Quick Send Form */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick InstaCart Order Payment</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            {/* Payment Method */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Payment Method</label>
              <div className="grid grid-cols-2 gap-3">
                {paymentMethods.map((method) => (
                  <button
                    key={method.id}
                    onClick={() => setSelectedMethod(method.id)}
                    className={cn(
                      "p-3 rounded-lg border-2 transition-all text-left",
                      selectedMethod === method.id
                        ? "border-blue-500 bg-blue-50"
                        : "border-gray-200 hover:border-gray-300"
                    )}
                  >
                    <div className="flex items-center space-x-3">
                      <method.icon className="w-5 h-5 text-gray-600" />
                      <span className="text-sm font-medium text-gray-900">{method.name}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Amount */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Order Amount</label>
              <div className="relative">
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
                <div className="absolute inset-y-0 right-0 flex items-center pr-3">
                  <span className="text-gray-500 text-sm">
                    {selectedMethod === 'x402' || selectedMethod === 'usdc' ? 'USDC' : 'USD'}
                  </span>
                </div>
              </div>
            </div>

            {/* Store Selection */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Store</label>
              <select className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500">
                <option>InstaCart • Whole Foods Market</option>
                <option>InstaCart • Safeway</option>
                <option>InstaCart • Trader Joes</option>
                <option>InstaCart • Costco</option>
                <option>InstaCart • Kroger</option>
              </select>
            </div>

            {/* Order ID */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Order ID</label>
              <input
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="IC20250120001"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            {/* Delivery Address */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Delivery Address</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="123 Main St, City, State 12345"
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            {/* Pay for Order Button */}
            <button
              onClick={handleSendPayment}
              disabled={!amount || !recipient || isProcessing}
              className={cn(
                "w-full py-3 rounded-lg font-semibold transition-colors flex items-center justify-center space-x-2",
                !amount || !recipient || isProcessing
                  ? "bg-gray-300 text-gray-500 cursor-not-allowed"
                  : "bg-blue-600 text-white hover:bg-blue-700"
              )}
            >
              <ShoppingCartIcon className="w-5 h-5" />
              <span>{isProcessing ? 'Processing Payment...' : 'Pay for InstaCart Order'}</span>
            </button>
          </div>

          {/* Payment Summary */}
          <div className="bg-gray-50 rounded-lg p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">x402 Payment Summary</h3>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-gray-600">Order Total:</span>
                <span className="font-semibold">
                  {amount || '0'} {selectedMethod === 'x402' || selectedMethod === 'usdc' ? 'USDC' : 'USD'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">USD Value:</span>
                <span className="font-semibold">
                  ${amount ? (parseFloat(amount) * 1.0).toLocaleString() : '0'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">x402 Processing Fee:</span>
                <span className="font-semibold text-green-600">FREE</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Gas Fee:</span>
                <span className="font-semibold text-blue-600">$0.50</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">InstaCart Fee:</span>
                <span className="font-semibold">${amount ? (parseFloat(amount) * 0.039).toFixed(2) : '0.00'}</span>
              </div>
              <hr className="my-3" />
              <div className="flex justify-between text-lg">
                <span className="font-semibold">Total to Pay:</span>
                <span className="font-bold text-blue-600">
                  {amount ? (parseFloat(amount) + 0.50 + parseFloat(amount) * 0.039).toFixed(2) : '0.00'} USD
                </span>
              </div>
            </div>

            {/* x402 Benefits */}
            <div className="mt-6 p-3 bg-green-50 rounded-lg">
              <div className="flex items-start space-x-2">
                <ShieldCheckIcon className="w-5 h-5 text-green-600 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-green-900">x402 Benefits</p>
                  <p className="text-xs text-green-700 mt-1">
                    Instant settlement • No processing fees • No chargebacks • Fully compliant
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Payments */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        <div className="p-6 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">Recent InstaCart Payments</h2>
            <button className="text-sm text-blue-600 hover:text-blue-700">
              View All Orders
            </button>
          </div>
        </div>
        <div className="divide-y divide-gray-200">
          {recentGroceryPayments.map((payment) => (
            <div key={payment.id} className="p-6 hover:bg-gray-50">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-4">
                  <div className="flex-shrink-0">
                    {getStatusIcon(payment.status)}
                  </div>
                  <div>
                    <div className="flex items-center space-x-2 mb-1">
                      <span className="font-medium text-gray-900 capitalize">{payment.store}</span>
                      <span className="text-gray-400">•</span>
                      <span className="text-gray-600">{payment.date}</span>
                    </div>
                    <p className="text-sm text-gray-600">
                      Order: {payment.orderId} • {payment.category}
                    </p>
                    <p className="text-xs text-gray-500 capitalize">
                      Via {payment.method} • {payment.status}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="font-semibold text-gray-900">${payment.amount.toFixed(2)}</p>
                  <span className={getStatusBadge(payment.status)}>
                    {payment.status}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Grocery Payment Analytics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">Total Grocery Volume</p>
              <p className="text-2xl font-bold text-gray-900">$2,847</p>
              <p className="text-sm text-green-600">+23% from last month</p>
            </div>
            <ShoppingCartIcon className="w-8 h-8 text-blue-600" />
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">x402 Success Rate</p>
              <p className="text-2xl font-bold text-gray-900">99.2%</p>
              <p className="text-sm text-green-600">+1.2% from last month</p>
            </div>
            <CheckCircleIcon className="w-8 h-8 text-green-600" />
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-gray-600">Avg Settlement Time</p>
              <p className="text-2xl font-bold text-gray-900">2.1s</p>
              <p className="text-sm text-green-600">-0.3s from last month</p>
            </div>
            <ClockIcon className="w-8 h-8 text-purple-600" />
          </div>
        </div>
      </div>

      {/* x402 Performance Section */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">x402 Protocol Performance</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div className="text-center">
            <div className="text-2xl font-bold text-green-600">2,847</div>
            <div className="text-sm text-gray-600">Total Transactions</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-blue-600">$47.50</div>
            <div className="text-sm text-gray-600">Fees Saved</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-purple-600">99.8%</div>
            <div className="text-sm text-gray-600">Settlement Rate</div>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-orange-600">0%</div>
            <div className="text-sm text-gray-600">Chargebacks</div>
          </div>
        </div>
      </div>
    </div>
  )
}
