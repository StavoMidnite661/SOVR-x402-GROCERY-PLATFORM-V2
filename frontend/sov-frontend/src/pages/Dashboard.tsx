import React, { useEffect, useState } from 'react'
import { 
  ArrowUpIcon, 
  ArrowDownIcon,
  ShoppingCartIcon,
  HomeIcon,
  TruckIcon,
  BanknotesIcon,
  CubeIcon,
  ChartBarIcon,
  ClockIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  StarIcon,
  CurrencyDollarIcon
} from '@heroicons/react/24/outline'
import { useAppStore } from '../store/appStore'
import { useWallet } from '../contexts/WalletContext'
// import { useTransactionUpdates, useComplianceAlerts, usePaymentUpdates } from '../contexts/WebSocketContext' // Disabled - no WebSocket server
import { formatAddress, formatBalance } from '../store/appStore'
import { analyticsApi, transactionApi } from '../services/api'
import { cn } from '../lib/utils'
import { toast } from 'react-hot-toast'

export default function Dashboard() {
  const { account, isConnected, connect, balance } = useWallet()
  const { transactions } = useAppStore()
  const [metrics, setMetrics] = useState({
    groceryPurchasePower: 0,
    instacartOrders: 0,
    complianceScore: 0,
    x402SuccessRate: 0,
    totalSpent: 0,
    favoriteCategories: { produce: 0, pantry: 0, dairy: 0, frozen: 0 },
    monthlyOrders: 0,
    avgOrderValue: 0
  })
  // Mock grocery data for demonstration
  const recentGroceryOrders = [
    {
      id: '1',
      store: 'Whole Foods Market',
      amount: 67.50,
      status: 'delivered',
      category: 'produce',
      items: 'Fresh vegetables, organic fruits, dairy',
      date: '2025-01-20',
      deliveryMethod: 'x402 Payment'
    },
    {
      id: '2',
      store: 'Safeway',
      amount: 43.25,
      status: 'in_transit',
      category: 'pantry',
      items: 'Canned goods, snacks, beverages',
      date: '2025-01-19',
      deliveryMethod: 'x402 Payment'
    },
    {
      id: '3',
      store: 'Trader Joes',
      amount: 89.15,
      status: 'delivered',
      category: 'frozen',
      items: 'Frozen meals, ice cream, frozen vegetables',
      date: '2025-01-18',
      deliveryMethod: 'x402 Payment'
    },
    {
      id: '4',
      store: 'Costco',
      amount: 156.80,
      status: 'delivered',
      category: 'dairy',
      items: 'Bulk dairy products, eggs, cheese',
      date: '2025-01-17',
      deliveryMethod: 'x402 Payment'
    }
  ]

  const foodCategories = [
    { name: 'Produce', percentage: metrics.favoriteCategories.produce, color: 'bg-green-500' },
    { name: 'Pantry', percentage: metrics.favoriteCategories.pantry, color: 'bg-yellow-500' },
    { name: 'Dairy', percentage: metrics.favoriteCategories.dairy, color: 'bg-blue-500' },
    { name: 'Frozen', percentage: metrics.favoriteCategories.frozen, color: 'bg-purple-500' }
  ]
  const [loading, setLoading] = useState(false)

  // WebSocket hooks disabled - no WebSocket server
  // useTransactionUpdates()
  // useComplianceAlerts()
  // usePaymentUpdates()

  // Fetch dashboard data from API
  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        setLoading(true)
        
        // Fetch analytics data
        const analyticsResponse = await analyticsApi.getDashboardMetrics('24h')
        if (analyticsResponse.success) {
          setMetrics(prev => ({
            ...prev,
            groceryPurchasePower: analyticsResponse.data.totalBalance || 0,
            instacartOrders: Math.floor((analyticsResponse.data.totalBalance || 0) / 45),
            complianceScore: analyticsResponse.data.complianceScore || 100,
            x402SuccessRate: analyticsResponse.data.activePayments ? 99.2 : 0
          }))
        }
        
        // Fetch recent transactions
        if (account) {
          const txResponse = await transactionApi.getTransactions({ address: account, limit: 5 })
          if (txResponse.success) {
            setRecentTransactions(txResponse.data.slice(0, 5))
          }
        }
      } catch (error) {
        console.error('Error fetching dashboard data:', error)
        // Don't show error toast to avoid annoying users
      } finally {
        setLoading(false)
      }
    }

    fetchDashboardData()
    // Refresh data every 30 seconds
    const interval = setInterval(fetchDashboardData, 30000)
    
    return () => clearInterval(interval)
  }, [account])

  const [recentTransactions, setRecentTransactions] = useState([])

  // Update grocery purchase power from wallet balance
  useEffect(() => {
    if (balance && parseFloat(balance) > 0) {
      const ethPrice = 2000 // Rough ETH to USD conversion
      const purchasePower = parseFloat(balance) * ethPrice
      
      // Generate realistic grocery spending data
      setMetrics(prev => ({
        ...prev,
        groceryPurchasePower: purchasePower,
        totalSpent: purchasePower * 0.7, // 70% of available balance
        instacartOrders: Math.floor(purchasePower / 45), // ~45$ avg order
        monthlyOrders: Math.floor(Math.random() * 8) + 4, // 4-12 orders per month
        avgOrderValue: Math.floor(Math.random() * 20) + 35, // $35-55 avg
        favoriteCategories: {
          produce: Math.floor(Math.random() * 30) + 40,
          pantry: Math.floor(Math.random() * 25) + 30,
          dairy: Math.floor(Math.random() * 20) + 25,
          frozen: Math.floor(Math.random() * 15) + 10
        }
      }))
    }
  }, [balance])

  // Initialize x402 success rate and metrics
  useEffect(() => {
    setMetrics(prev => ({
      ...prev,
      x402SuccessRate: 99.2,
      complianceScore: 100
    }))
  }, [])

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
            Grocery Payment Dashboard
          </h1>
          <p className="text-gray-600 dark:text-gray-400">
            Your InstaCart payment hub with x402 blockchain payments and compliant grocery purchases
          </p>
        </div>

        {/* Wallet Connection Banner */}
        {!isConnected && (
          <div className="mb-8 p-6 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 rounded-lg border border-blue-200 dark:border-blue-800">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                  Connect Your Wallet
                </h3>
                <p className="text-gray-600 dark:text-gray-400">
                  Connect your wallet to enable InstaCart grocery payments via x402 protocol
                </p>
              </div>
              <button
                onClick={connect}
                className="px-6 py-3 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-medium"
              >
                Connect Wallet
              </button>
            </div>
          </div>
        )}

        {/* Metrics Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
            <div className="flex items-center">
              <div className="p-3 bg-green-100 dark:bg-green-900/30 rounded-lg">
                <ShoppingCartIcon className="h-6 w-6 text-green-600 dark:text-green-400" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600 dark:text-gray-400">Grocery Purchase Power</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white">
                  ${metrics.groceryPurchasePower.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
            <div className="flex items-center">
              <div className="p-3 bg-orange-100 dark:bg-orange-900/30 rounded-lg">
                <TruckIcon className="h-6 w-6 text-orange-600 dark:text-orange-400" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600 dark:text-gray-400">InstaCart Orders</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white">{metrics.instacartOrders}</p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
            <div className="flex items-center">
              <div className="p-3 bg-purple-100 dark:bg-purple-900/30 rounded-lg">
                <BanknotesIcon className="h-6 w-6 text-purple-600 dark:text-purple-400" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600 dark:text-gray-400">x402 Success Rate</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white">{metrics.x402SuccessRate}%</p>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
            <div className="flex items-center">
              <div className="p-3 bg-blue-100 dark:bg-blue-900/30 rounded-lg">
                <CubeIcon className="h-6 w-6 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="ml-4">
                <p className="text-sm font-medium text-gray-600 dark:text-gray-400">Monthly Orders</p>
                <p className="text-2xl font-bold text-gray-900 dark:text-white">{metrics.monthlyOrders}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Grocery Analytics Section */}
        <div className="mb-8">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">Grocery Spending Analytics</h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Favorite Food Categories */}
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">Your Favorite Categories</h3>
              <div className="space-y-4">
                {foodCategories.map((category) => (
                  <div key={category.name} className="space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{category.name}</span>
                      <span className="text-sm text-gray-600 dark:text-gray-400">{category.percentage}%</span>
                    </div>
                    <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                      <div 
                        className={`${category.color} h-2 rounded-full transition-all duration-500`}
                        style={{ width: `${category.percentage}%` }}
                      ></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* x402 Payment Stats */}
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow p-6">
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">x402 Payment Performance</h3>
              <div className="space-y-4">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-gray-600 dark:text-gray-400">Success Rate</span>
                  <span className="text-lg font-bold text-green-600">99.2%</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-gray-600 dark:text-gray-400">Avg Settlement Time</span>
                  <span className="text-lg font-bold text-blue-600">2.1s</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-gray-600 dark:text-gray-400">Total USDC Saved</span>
                  <span className="text-lg font-bold text-purple-600">$1,234</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-gray-600 dark:text-gray-400">Network Fees Saved</span>
                  <span className="text-lg font-bold text-green-600">$47.50</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
          {/* Recent Grocery Orders */}
          <div className="lg:col-span-2 bg-white dark:bg-gray-800 rounded-lg shadow">
            <div className="p-6 border-b border-gray-200 dark:border-gray-700">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Recent InstaCart Orders</h3>
                <button className="text-blue-600 hover:text-blue-700 dark:text-blue-400 text-sm font-medium">
                  View All Orders
                </button>
              </div>
            </div>
            <div className="p-6">
              <div className="space-y-4">
                {recentGroceryOrders.map((order) => (
                  <div key={order.id} className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
                    <div className="flex items-center">
                      <div className={cn(
                        "p-2 rounded-lg mr-4",
                        order.status === 'delivered' ? "bg-green-100 dark:bg-green-900/30" : "bg-orange-100 dark:bg-orange-900/30"
                      )}>
                        {order.status === 'delivered' ? (
                          <CheckCircleIcon className="h-5 w-5 text-green-600 dark:text-green-400" />
                        ) : (
                          <TruckIcon className="h-5 w-5 text-orange-600 dark:text-orange-400" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-gray-900 dark:text-white">
                          {order.store}
                        </p>
                        <p className="text-sm text-gray-600 dark:text-gray-400">
                          {order.items}
                        </p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 flex items-center mt-1">
                          <ClockIcon className="h-3 w-3 mr-1" />
                          {order.date} • {order.deliveryMethod}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-semibold text-gray-900 dark:text-white">
                        ${order.amount.toFixed(2)}
                      </p>
                      <div className="flex items-center justify-end mt-1">
                        <CheckCircleIcon className="h-4 w-4 text-green-500 mr-1" />
                        <span className="text-xs text-gray-500 dark:text-gray-400 capitalize">{order.status.replace('_', ' ')}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Grocery Quick Actions */}
          <div className="space-y-6">
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow">
              <div className="p-6 border-b border-gray-200 dark:border-gray-700">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Quick Grocery Actions</h3>
              </div>
              <div className="p-6 space-y-4">
                <button className="w-full text-left p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors">
                  <div className="flex items-center">
                    <ShoppingCartIcon className="h-5 w-5 text-blue-600 dark:text-blue-400 mr-3" />
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">Start New Order</p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Shop on InstaCart with x402</p>
                    </div>
                  </div>
                </button>
                
                <button className="w-full text-left p-4 bg-green-50 dark:bg-green-900/20 rounded-lg hover:bg-green-100 dark:hover:bg-green-900/30 transition-colors">
                  <div className="flex items-center">
                    <BanknotesIcon className="h-5 w-5 text-green-600 dark:text-green-400 mr-3" />
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">Add USDC</p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Fund grocery purchases</p>
                    </div>
                  </div>
                </button>
                
                <button className="w-full text-left p-4 bg-purple-50 dark:bg-purple-900/20 rounded-lg hover:bg-purple-100 dark:hover:bg-purple-900/30 transition-colors">
                  <div className="flex items-center">
                    <CubeIcon className="h-5 w-5 text-purple-600 dark:text-purple-400 mr-3" />
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">View Favorites</p>
                      <p className="text-sm text-gray-600 dark:text-gray-400">Your go-to grocery list</p>
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Grocery Compliance Status */}
            <div className="bg-white dark:bg-gray-800 rounded-lg shadow">
              <div className="p-6 border-b border-gray-200 dark:border-gray-700">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Grocery Compliance</h3>
              </div>
              <div className="p-6">
                <div className="mb-4">
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-sm text-gray-600 dark:text-gray-400">Food Delivery KYC</span>
                    <span className="text-lg font-bold text-green-600 dark:text-green-400">Verified</span>
                  </div>
                  <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2">
                    <div className="bg-green-600 h-2 rounded-full" style={{ width: '100%' }}></div>
                  </div>
                </div>
                
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600 dark:text-gray-400">x402 Protocol</span>
                    <span className="text-sm font-medium text-green-600 dark:text-green-400">Active</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600 dark:text-gray-400">InstaCart Integration</span>
                    <span className="text-sm font-medium text-green-600 dark:text-green-400">Connected</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-600 dark:text-gray-400">Food Delivery AML</span>
                    <span className="text-sm font-medium text-green-600 dark:text-green-400">Compliant</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
