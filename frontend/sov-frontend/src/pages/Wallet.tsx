import React, { useState, useEffect } from 'react'
import { 
  WalletIcon,
  PlusIcon,
  ArrowUpIcon,
  ArrowDownIcon,
  EyeIcon,
  EyeSlashIcon,
  Cog6ToothIcon,
  DocumentDuplicateIcon,
  ExclamationTriangleIcon
} from '@heroicons/react/24/outline'
import { useAppStore, formatAddress, formatBalance } from '../store/appStore'
import { useWallet } from '../contexts/WalletContext'
import { addNetwork, SUPPORTED_NETWORKS } from '../contexts/WalletContext'
import { toast } from 'react-hot-toast'
import { cn } from '../lib/utils'

export default function Wallet() {
  const { wallet, setWallet } = useAppStore()
  const { connect, disconnect, switchNetwork } = useWallet()
  const [showBalances, setShowBalances] = useState(true)
  const [selectedNetwork, setSelectedNetwork] = useState(wallet?.chainId || 84532)

  const networks = [
    { id: 1, name: 'Ethereum', color: 'blue' },
    { id: 8453, name: 'Base', color: 'blue' },
    { id: 84532, name: 'Base Sepolia', color: 'green' },
    { id: 137, name: 'Polygon', color: 'purple' },
  ]

  const tokens = [
    { symbol: 'ETH', name: 'Ethereum', balance: wallet?.balance || '0', usdValue: '0', color: 'blue' },
    { symbol: 'SOVR', name: 'SOVR Token', balance: '0', usdValue: '0', color: 'green' },
    { symbol: 'USDC', name: 'USD Coin', balance: '0', usdValue: '0', color: 'blue' },
    { symbol: 'USDT', name: 'Tether', balance: '0', usdValue: '0', color: 'green' },
  ]

  const handleSwitchNetwork = async (chainId: number) => {
    try {
      await switchNetwork(chainId)
      setSelectedNetwork(chainId)
      toast.success(`Switched to ${SUPPORTED_NETWORKS[chainId as keyof typeof SUPPORTED_NETWORKS]?.chainName || 'Network'}`)
    } catch (error) {
      toast.error('Failed to switch network')
    }
  }

  const handleCopyAddress = () => {
    if (wallet?.address) {
      navigator.clipboard.writeText(wallet.address)
      toast.success('Address copied to clipboard')
    }
  }

  const handleAddToken = (symbol: string) => {
    toast.success(`${symbol} token added to wallet`)
  }

  if (!wallet) {
    return (
      <div className="flex flex-col items-center justify-center h-64">
        <WalletIcon className="w-16 h-16 text-gray-400 mb-4" />
        <h3 className="text-lg font-semibold text-gray-900 mb-2">No Wallet Connected</h3>
        <p className="text-gray-600 mb-4">Connect your wallet to view and manage your assets</p>
        <button
          onClick={() => window.location.href = '/login'}
          className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
        >
          Connect Wallet
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Wallet</h1>
          <p className="text-gray-600 mt-1">Manage your multi-chain assets and network connections</p>
        </div>
        <button className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors">
          <PlusIcon className="w-4 h-4" />
          <span>Add Token</span>
        </button>
      </div>

      {/* Wallet Overview */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-4">
            <div className="w-16 h-16 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center">
              <WalletIcon className="w-8 h-8 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-gray-900">My Wallet</h2>
              <div className="flex items-center space-x-2">
                <p className="text-gray-600 font-mono">{formatAddress(wallet.address)}</p>
                <button
                  onClick={handleCopyAddress}
                  className="p-1 hover:bg-gray-100 rounded"
                >
                  <DocumentDuplicateIcon className="w-4 h-4 text-gray-400" />
                </button>
              </div>
            </div>
          </div>
          <div className="flex items-center space-x-3">
            <button
              onClick={() => setShowBalances(!showBalances)}
              className="p-2 hover:bg-gray-100 rounded-lg"
            >
              {showBalances ? (
                <EyeSlashIcon className="w-5 h-5 text-gray-600" />
              ) : (
                <EyeIcon className="w-5 h-5 text-gray-600" />
              )}
            </button>
            <button
              onClick={() => window.location.href = '/settings'}
              className="p-2 hover:bg-gray-100 rounded-lg"
            >
              <Cog6ToothIcon className="w-5 h-5 text-gray-600" />
            </button>
            <button
              onClick={disconnect}
              className="px-4 py-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
            >
              Disconnect
            </button>
          </div>
        </div>

        {/* Network Selection */}
        <div className="mb-6">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Active Network</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {networks.map((network) => (
              <button
                key={network.id}
                onClick={() => handleSwitchNetwork(network.id)}
                className={cn(
                  "p-3 rounded-lg border-2 transition-all",
                  selectedNetwork === network.id
                    ? "border-blue-500 bg-blue-50"
                    : "border-gray-200 hover:border-gray-300"
                )}
              >
                <div className="text-center">
                  <div className={cn(
                    "w-8 h-8 rounded-full mx-auto mb-2 flex items-center justify-center",
                    network.color === 'blue' ? 'bg-blue-100' :
                    network.color === 'green' ? 'bg-green-100' : 'bg-purple-100'
                  )}>
                    <span className={cn(
                      "text-sm font-bold",
                      network.color === 'blue' ? 'text-blue-600' :
                      network.color === 'green' ? 'text-green-600' : 'text-purple-600'
                    )}>
                      {network.name.slice(0, 2).toUpperCase()}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-gray-900">{network.name}</p>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Total Balance */}
        <div className="bg-gray-50 rounded-lg p-4 mb-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">Total Balance</p>
              <p className="text-2xl font-bold text-gray-900">
                {showBalances ? `$${(parseFloat(wallet.balance) * 2000).toLocaleString()}` : '****'}
              </p>
            </div>
            <div className="text-right">
              <p className="text-sm text-gray-600">ETH Balance</p>
              <p className="text-xl font-semibold text-gray-900">
                {showBalances ? `${formatBalance(wallet.balance)} ETH` : '****'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Token Balances */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">Token Balances</h2>
        </div>
        <div className="divide-y divide-gray-200">
          {tokens.map((token) => (
            <div key={token.symbol} className="p-6 flex items-center justify-between hover:bg-gray-50">
              <div className="flex items-center space-x-4">
                <div className={cn(
                  "w-10 h-10 rounded-full flex items-center justify-center",
                  token.color === 'blue' ? 'bg-blue-100' :
                  token.color === 'green' ? 'bg-green-100' : 'bg-purple-100'
                )}>
                  <span className={cn(
                    "font-bold text-sm",
                    token.color === 'blue' ? 'text-blue-600' :
                    token.color === 'green' ? 'text-green-600' : 'text-purple-600'
                  )}>
                    {token.symbol}
                  </span>
                </div>
                <div>
                  <p className="font-semibold text-gray-900">{token.symbol}</p>
                  <p className="text-sm text-gray-500">{token.name}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="font-semibold text-gray-900">
                  {showBalances ? token.balance : '****'} {token.symbol}
                </p>
                <p className="text-sm text-gray-500">
                  {showBalances ? `$${parseFloat(token.usdValue).toLocaleString()}` : '****'}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h3>
          <div className="space-y-3">
            <button className="w-full flex items-center space-x-3 p-3 text-left hover:bg-gray-50 rounded-lg transition-colors">
              <ArrowUpIcon className="w-5 h-5 text-green-600" />
              <div>
                <p className="font-medium text-gray-900">Send</p>
                <p className="text-sm text-gray-500">Transfer tokens to another wallet</p>
              </div>
            </button>
            <button className="w-full flex items-center space-x-3 p-3 text-left hover:bg-gray-50 rounded-lg transition-colors">
              <ArrowDownIcon className="w-5 h-5 text-blue-600" />
              <div>
                <p className="font-medium text-gray-900">Receive</p>
                <p className="text-sm text-gray-500">Get your wallet address or QR code</p>
              </div>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Security Status</h3>
          <div className="space-y-3">
            <div className="flex items-center space-x-3">
              <div className="w-3 h-3 bg-green-400 rounded-full"></div>
              <p className="text-sm text-gray-900">Wallet Connected Securely</p>
            </div>
            <div className="flex items-center space-x-3">
              <div className="w-3 h-3 bg-green-400 rounded-full"></div>
              <p className="text-sm text-gray-900">Private Keys Secure</p>
            </div>
            <div className="flex items-center space-x-3">
              <div className="w-3 h-3 bg-yellow-400 rounded-full"></div>
              <p className="text-sm text-gray-900">KYC Verification Pending</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
