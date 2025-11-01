import React, { useEffect, useState } from 'react'
import { 
  ArrowUpIcon, 
  ArrowDownIcon,
  WalletIcon,
  CreditCardIcon,
  ShieldCheckIcon,
  ChartBarIcon,
  ClockIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon
} from '@heroicons/react/24/outline'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar } from 'recharts'
import { useAppStore } from '../store/appStore'
import { useWallet } from '../contexts/WalletContext'
import { useTransactionUpdates, useComplianceAlerts, usePaymentUpdates } from '../contexts/WebSocketContext'
import { formatAddress, formatBalance } from '../store/appStore'
import { cn } from '../lib/utils'

// Mock data for charts (replace with real data from APIs)
const transactionData = [
  { time: '00:00', volume: 1200, count: 15 },
  { time: '04:00', volume: 800, count: 8 },
  { time: '08:00', volume: 2100, count: 25 },
  { time: '12:00', volume: 3200, count: 40 },
  { time: '16:00', volume: 2800, count: 35 },
  { time: '20:00', volume: 1900, count: 20 },
  { time: '24:00', volume: 1500, count: 18 },
]

const paymentMethodData = [
  { name: 'Crypto', value: 45, color: '#3B82F6' },
  { name: 'Card', value: 30, color: '#10B981' },
  { name: 'Bank', value: 20, color: '#F59E0B' },
  { name: 'Other', value: 5, color: '#6B7280' },
]

const complianceStatusData = [
  { status: 'Passed', count: 1250, color: '#10B981' },
  { status: 'Pending', count: 85, color: '#F59E0B' },
  { status: 'Failed', count: 12, color: '#EF4444' },
  { status: 'Review', count: 23, color: '#8B5CF6' },
]

const StatCard = ({ 
  title, 
  value, 
  change, 
  changeType, 
  icon: Icon, 
  color = 'blue' 
}: {
  title: string
  value: string | number
  change?: string
  changeType?: 'increase' | 'decrease'
  icon: React.ComponentType<{ className?: string }>
  color?: 'blue' | 'green' | 'yellow' | 'red' | 'purple'
}) => {
  const colorClasses = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-green-50 text-green-600',
    yellow: 'bg-yellow-50 text-yellow-600',
    red: 'bg-red-50 text-red-600',
    purple: 'bg-purple-50 text-purple-600',
  }

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-600">{title}</p>
          <p className="text-2xl font-bold text-gray-900 mt-2">{value}</p>
          {change && (
            <div className={cn(
              "flex items-center mt-2 text-sm",
              changeType === 'increase' ? 'text-green-600' : 'text-red-600'
            )}>
              {changeType === 'increase' ? (
                <ArrowUpIcon className="w-4 h-4 mr-1" />
              ) : (
                <ArrowDownIcon className="w-4 h-4 mr-1" />
              )}
              {change}
            </div>
          )}
        </div>
        <div className={cn("p-3 rounded-lg", colorClasses[color])}>
          <Icon className="w-6 h-6" />
        </div>
      </div>
    </div>
  )
}

const QuickAction = ({ 
  title, 
  description, 
  icon: Icon, 
  onClick, 
  color = 'blue' 
}: {
  title: string
  description: string
  icon: React.ComponentType<{ className?: string }>
  onClick: () => void
  color?: 'blue' | 'green' | 'yellow' | 'purple'
}) => {
  const colorClasses = {
    blue: 'bg-blue-600 hover:bg-blue-700',
    green: 'bg-green-600 hover:bg-green-700',
    yellow: 'bg-yellow-600 hover:bg-yellow-700',
    purple: 'bg-purple-600 hover:bg-purple-700',
  }

  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full p-4 rounded-lg text-white transition-colors text-left",
        colorClasses[color]
      )}
    >
      <Icon className="w-6 h-6 mb-2" />
      <h3 className="font-semibold">{title}</h3>
      <p className="text-sm opacity-90">{description}</p>
    </button>
  )
}

export default function Dashboard() {
  const { wallet, transactions, complianceChecks, payments } = useAppStore()
  const { account } = useWallet()
  const transactionUpdates = useTransactionUpdates()
  const complianceAlerts = useComplianceAlerts()
  const paymentUpdates = usePaymentUpdates()
  
  const [dashboardData, setDashboardData] = useState({
    totalBalance: '0',
    totalTransactions: 0,
    monthlyVolume: 0,
    complianceScore: 0,
  })

  useEffect(() => {
    // Calculate dashboard metrics (replace with real API calls)
    const totalBalance = wallet?.balance || '0'
    const totalTransactions = transactions.length
    const monthlyVolume = transactions
      .filter(tx => {
        const txDate = new Date(tx.timestamp)
        const now = new Date()
        return txDate.getMonth() === now.getMonth() && txDate.getFullYear() === now.getFullYear()
      })
      .reduce((sum, tx) => sum + parseFloat(tx.amount), 0)

    const passedChecks = complianceChecks.filter(check => check.status === 'passed').length
    const totalChecks = complianceChecks.length || 1
    const complianceScore = Math.round((passedChecks / totalChecks) * 100)

    setDashboardData({
      totalBalance,
      totalTransactions,
      monthlyVolume,
      complianceScore,
    })
  }, [wallet, transactions, complianceChecks])

  const recentTransactions = transactions.slice(0, 5)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-600 mt-1">
          Welcome back! Here's what's happening with your SOVR account.
        </p>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard
          title="Total Balance"
          value={`${formatBalance(dashboardData.totalBalance)} ETH`}
          change="+12.5% from last month"
          changeType="increase"
          icon={WalletIcon}
          color="blue"
        />
        <StatCard
          title="Total Transactions"
          value={dashboardData.totalTransactions}
          change="+8 this week"
          changeType="increase"
          icon={ArrowUpIcon}
          color="green"
        />
        <StatCard
          title="Monthly Volume"
          value={`$${(dashboardData.monthlyVolume * 2000).toLocaleString()}`}
          change="+15.3% from last month"
          changeType="increase"
          icon={ChartBarIcon}
          color="purple"
        />
        <StatCard
          title="Compliance Score"
          value={`${dashboardData.complianceScore}%`}
          change={dashboardData.complianceScore >= 90 ? "Excellent" : "Needs attention"}
          icon={ShieldCheckIcon}
          color={dashboardData.complianceScore >= 90 ? "green" : "yellow"}
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Transaction Volume Chart */}
        <div className="lg:col-span-2 bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Transaction Volume (24h)</h3>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={transactionData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="time" stroke="#6b7280" fontSize={12} />
              <YAxis stroke="#6b7280" fontSize={12} />
              <Tooltip 
                contentStyle={{ 
                  backgroundColor: 'white', 
                  border: '1px solid #e5e7eb',
                  borderRadius: '8px'
                }} 
              />
              <Line 
                type="monotone" 
                dataKey="volume" 
                stroke="#3b82f6" 
                strokeWidth={2}
                dot={{ fill: '#3b82f6', strokeWidth: 2, r: 4 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Payment Methods Distribution */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Payment Methods</h3>
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie
                data={paymentMethodData}
                cx="50%"
                cy="50%"
                innerRadius={40}
                outerRadius={80}
                paddingAngle={5}
                dataKey="value"
              >
                {paymentMethodData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div className="mt-4 space-y-2">
            {paymentMethodData.map((method) => (
              <div key={method.name} className="flex items-center justify-between text-sm">
                <div className="flex items-center space-x-2">
                  <div 
                    className="w-3 h-3 rounded-full" 
                    style={{ backgroundColor: method.color }}
                  />
                  <span className="text-gray-600">{method.name}</span>
                </div>
                <span className="font-medium">{method.value}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Actions & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Quick Actions */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h3>
          <div className="space-y-3">
            <QuickAction
              title="Send Payment"
              description="Transfer funds to any wallet"
              icon={ArrowUpIcon}
              onClick={() => {/* Navigate to payments */}}
              color="blue"
            />
            <QuickAction
              title="Request Payment"
              description="Generate payment request"
              icon={ArrowDownIcon}
              onClick={() => {/* Navigate to payments */}}
              color="green"
            />
            <QuickAction
              title="Compliance Check"
              description="Verify transaction compliance"
              icon={ShieldCheckIcon}
              onClick={() => {/* Navigate to compliance */}}
              color="purple"
            />
          </div>
        </div>

        {/* Recent Transactions */}
        <div className="lg:col-span-2 bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-900">Recent Transactions</h3>
            <button className="text-sm text-blue-600 hover:text-blue-700">
              View all
            </button>
          </div>
          <div className="space-y-3">
            {recentTransactions.length > 0 ? (
              recentTransactions.map((tx) => (
                <div key={tx.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                  <div className="flex items-center space-x-3">
                    <div className={cn(
                      "w-8 h-8 rounded-full flex items-center justify-center",
                      tx.status === 'confirmed' ? 'bg-green-100' :
                      tx.status === 'pending' ? 'bg-yellow-100' : 'bg-red-100'
                    )}>
                      {tx.status === 'confirmed' ? (
                        <CheckCircleIcon className="w-4 h-4 text-green-600" />
                      ) : tx.status === 'pending' ? (
                        <ClockIcon className="w-4 h-4 text-yellow-600" />
                      ) : (
                        <ExclamationTriangleIcon className="w-4 h-4 text-red-600" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-gray-900">
                        {tx.type === 'send' ? 'Sent' : 'Received'} {tx.amount} {tx.token}
                      </p>
                      <p className="text-xs text-gray-500">
                        {formatAddress(tx.to || tx.from)}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-gray-900">
                      {new Date(tx.timestamp).toLocaleDateString()}
                    </p>
                    <p className="text-xs text-gray-500 capitalize">
                      {tx.status}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-8">
                <WalletIcon className="w-12 h-12 text-gray-400 mx-auto mb-4" />
                <p className="text-gray-500">No transactions yet</p>
                <p className="text-sm text-gray-400">Start by sending or receiving your first payment</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compliance Status */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Compliance Status</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {complianceStatusData.map((item) => (
            <div key={item.status} className="text-center">
              <div 
                className="w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-2"
                style={{ backgroundColor: `${item.color}20` }}
              >
                <span className="text-xl font-bold" style={{ color: item.color }}>
                  {item.count}
                </span>
              </div>
              <p className="text-sm font-medium text-gray-900">{item.status}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Live Updates */}
      {(transactionUpdates.length > 0 || complianceAlerts.length > 0 || paymentUpdates.length > 0) && (
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
          <h3 className="text-lg font-semibold text-blue-900 mb-2">Live Updates</h3>
          <div className="space-y-2">
            {transactionUpdates.slice(0, 2).map((update, index) => (
              <p key={index} className="text-sm text-blue-700">
                • New transaction update received
              </p>
            ))}
            {complianceAlerts.slice(0, 1).map((alert, index) => (
              <p key={index} className="text-sm text-blue-700">
                • Compliance alert: {alert.type}
              </p>
            ))}
            {paymentUpdates.slice(0, 1).map((update, index) => (
              <p key={index} className="text-sm text-blue-700">
                • Payment status updated
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
