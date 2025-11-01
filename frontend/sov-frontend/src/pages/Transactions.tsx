import React, { useState, useEffect } from 'react'
import { 
  MagnifyingGlassIcon,
  FunnelIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  ClockIcon,
  CheckCircleIcon,
  XCircleIcon,
  EyeIcon,
  DocumentDuplicateIcon
} from '@heroicons/react/24/outline'
import { useAppStore, formatAddress } from '../store/appStore'
import { cn } from '../lib/utils'

export default function Transactions() {
  const { transactions } = useAppStore()
  const [filteredTransactions, setFilteredTransactions] = useState(transactions)
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState('all')

  useEffect(() => {
    let filtered = transactions

    // Apply search filter
    if (searchTerm) {
      filtered = filtered.filter(tx => 
        tx.hash.toLowerCase().includes(searchTerm.toLowerCase()) ||
        tx.from.toLowerCase().includes(searchTerm.toLowerCase()) ||
        tx.to?.toLowerCase().includes(searchTerm.toLowerCase())
      )
    }

    // Apply status filter
    if (statusFilter !== 'all') {
      filtered = filtered.filter(tx => tx.status === statusFilter)
    }

    // Apply type filter
    if (typeFilter !== 'all') {
      filtered = filtered.filter(tx => tx.type === typeFilter)
    }

    setFilteredTransactions(filtered)
  }, [transactions, searchTerm, statusFilter, typeFilter])

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'confirmed':
        return <CheckCircleIcon className="w-5 h-5 text-green-600" />
      case 'failed':
        return <XCircleIcon className="w-5 h-5 text-red-600" />
      case 'pending':
        return <ClockIcon className="w-5 h-5 text-yellow-600 animate-spin" />
      default:
        return <ClockIcon className="w-5 h-5 text-gray-600" />
    }
  }

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'send':
        return <ArrowUpIcon className="w-4 h-4 text-red-600" />
      case 'receive':
        return <ArrowDownIcon className="w-4 h-4 text-green-600" />
      default:
        return <ArrowUpIcon className="w-4 h-4 text-blue-600" />
    }
  }

  const getStatusBadge = (status: string) => {
    const baseClasses = "px-2 py-1 rounded-full text-xs font-medium"
    switch (status) {
      case 'confirmed':
        return cn(baseClasses, "bg-green-100 text-green-800")
      case 'failed':
        return cn(baseClasses, "bg-red-100 text-red-800")
      case 'pending':
        return cn(baseClasses, "bg-yellow-100 text-yellow-800")
      default:
        return cn(baseClasses, "bg-gray-100 text-gray-800")
    }
  }

  const handleCopyTxHash = (hash: string) => {
    navigator.clipboard.writeText(hash)
    // You would add toast notification here
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Transactions</h1>
          <p className="text-gray-600 mt-1">View and manage all your transaction history</p>
        </div>
        <div className="flex items-center space-x-3">
          <button className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
            Export CSV
          </button>
          <button className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors">
            Filter
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {/* Search */}
          <div className="relative">
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search transactions..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-4 py-2 w-full border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="failed">Failed</option>
          </select>

          {/* Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
          >
            <option value="all">All Types</option>
            <option value="send">Send</option>
            <option value="receive">Receive</option>
            <option value="swap">Swap</option>
            <option value="payment">Payment</option>
          </select>

          {/* Quick Stats */}
          <div className="flex items-center space-x-4 text-sm">
            <div className="text-center">
              <p className="text-gray-500">Total</p>
              <p className="font-semibold text-gray-900">{filteredTransactions.length}</p>
            </div>
            <div className="text-center">
              <p className="text-gray-500">This Month</p>
              <p className="font-semibold text-gray-900">
                {filteredTransactions.filter(tx => {
                  const txDate = new Date(tx.timestamp)
                  const now = new Date()
                  return txDate.getMonth() === now.getMonth() && txDate.getFullYear() === now.getFullYear()
                }).length}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Transactions List */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        {filteredTransactions.length > 0 ? (
          <div className="divide-y divide-gray-200">
            {filteredTransactions.map((tx) => (
              <div key={tx.id} className="p-6 hover:bg-gray-50 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-4">
                    {/* Status Icon */}
                    <div className="flex-shrink-0">
                      {getStatusIcon(tx.status)}
                    </div>

                    {/* Transaction Info */}
                    <div className="flex-1">
                      <div className="flex items-center space-x-2 mb-1">
                        {getTypeIcon(tx.type)}
                        <span className="font-medium text-gray-900 capitalize">
                          {tx.type}
                        </span>
                        <span className="text-gray-400">•</span>
                        <span className="text-gray-600">
                          {new Date(tx.timestamp).toLocaleDateString()}
                        </span>
                        <span className="text-gray-400">•</span>
                        <span className="text-gray-600">
                          {new Date(tx.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      
                      <div className="flex items-center space-x-4 text-sm text-gray-600">
                        <span>From: {formatAddress(tx.from)}</span>
                        {tx.to && (
                          <>
                            <span>→</span>
                            <span>To: {formatAddress(tx.to)}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-4">
                    {/* Amount */}
                    <div className="text-right">
                      <p className="font-semibold text-gray-900">
                        {tx.type === 'send' ? '-' : '+'}{tx.amount} {tx.token}
                      </p>
                      <p className="text-sm text-gray-500">
                        ${(parseFloat(tx.amount) * 2000).toLocaleString()}
                      </p>
                    </div>

                    {/* Status Badge */}
                    <span className={getStatusBadge(tx.status)}>
                      {tx.status}
                    </span>

                    {/* Actions */}
                    <div className="flex items-center space-x-2">
                      <button
                        onClick={() => handleCopyTxHash(tx.hash)}
                        className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100"
                        title="Copy Transaction Hash"
                      >
                        <DocumentDuplicateIcon className="w-4 h-4" />
                      </button>
                      <button
                        className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100"
                        title="View Details"
                      >
                        <EyeIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Transaction Hash */}
                <div className="mt-3 flex items-center space-x-2 text-sm text-gray-500">
                  <span>Tx Hash:</span>
                  <code className="font-mono bg-gray-100 px-2 py-1 rounded">
                    {tx.hash || 'Pending...'}
                  </code>
                  {tx.hash && (
                    <button
                      onClick={() => handleCopyTxHash(tx.hash)}
                      className="text-blue-600 hover:text-blue-700"
                    >
                      Copy
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-12">
            <ArrowUpIcon className="w-12 h-12 text-gray-400 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No transactions found</h3>
            <p className="text-gray-500">
              {searchTerm || statusFilter !== 'all' || typeFilter !== 'all'
                ? 'Try adjusting your filters'
                : 'Start by making your first transaction'
              }
            </p>
          </div>
        )}
      </div>

      {/* Pagination */}
      {filteredTransactions.length > 10 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-gray-700">
            Showing {filteredTransactions.length} of {transactions.length} transactions
          </p>
          <div className="flex space-x-2">
            <button className="px-3 py-1 border border-gray-300 rounded-lg hover:bg-gray-50">
              Previous
            </button>
            <button className="px-3 py-1 border border-gray-300 rounded-lg hover:bg-gray-50">
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
