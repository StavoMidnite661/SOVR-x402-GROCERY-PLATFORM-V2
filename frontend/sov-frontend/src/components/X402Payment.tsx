import React, { useState } from 'react'
import { 
  ShoppingCartIcon, 
  BanknotesIcon, 
  ShieldCheckIcon, 
  ClockIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  CurrencyDollarIcon,
  CogIcon
} from '@heroicons/react/24/outline'
import { useWallet } from '../contexts/WalletContext'
import { toast } from 'react-hot-toast'
import { SOVR_CONFIG } from '../config/sovConfig'

interface X402PaymentProps {
  orderId: string
  amount: string
  storeAddress: string
  storeName: string
  orderMetadata?: any
  onSuccess?: (txHash: string) => void
  onError?: (error: string) => void
  sovTokenAddress?: string // SOVR token contract address
}

export default function X402Payment({
  orderId,
  amount,
  storeAddress,
  storeName,
  orderMetadata,
  onSuccess,
  onError,
  sovTokenAddress
}: X402PaymentProps) {
  const { initiateX402Payment, initiateSOVRPayment, isConnected, connect } = useWallet()
  const [isProcessing, setIsProcessing] = useState(false)
  const [paymentStep, setPaymentStep] = useState<'initiate' | 'processing' | 'completed' | 'error'>('initiate')
  const [paymentMethod, setPaymentMethod] = useState<'usdc' | 'sov'>('usdc')
  const [txHash, setTxHash] = useState<string | null>(null)
  
  // Use provided address or fallback to config
  const effectiveSovTokenAddress = sovTokenAddress || SOVR_CONFIG.CONTRACT_ADDRESS

  const handleX402Payment = async () => {
    if (!isConnected) {
      try {
        await connect()
      } catch (error) {
        toast.error('Please connect your wallet to continue')
        return
      }
    }

    setIsProcessing(true)
    setPaymentStep('processing')

    try {
      let hash: string
      
      if (paymentMethod === 'sov') {
        // Process SOVR token payment
        if (!sovTokenAddress) {
          throw new Error('SOVR token address not available')
        }
        
        hash = await initiateSOVRPayment(
          orderId,
          amount,
          storeAddress,
          {
            storeName,
            groceryCategories: 1, // Default to fruits category
            ...orderMetadata
          },
          sovTokenAddress
        )
      } else {
        // Process USDC payment
        hash = await initiateX402Payment(
          orderId,
          amount,
          storeAddress,
          {
            storeName,
            ...orderMetadata
          }
        )
      }

      setTxHash(hash)
      setPaymentStep('completed')
      toast.success(`x402 ${paymentMethod === 'sov' ? 'SOVR' : 'USDC'} payment completed successfully!`)
      
      if (onSuccess) {
        onSuccess(hash)
      }
    } catch (error: any) {
      setPaymentStep('error')
      toast.error('x402 payment failed: ' + (error.message || 'Unknown error'))
      
      if (onError) {
        onError(error.message || 'Payment failed')
      }
    } finally {
      setIsProcessing(false)
    }
  }

  if (!isConnected) {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="text-center">
          <div className="mx-auto w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mb-4">
            <CurrencyDollarIcon className="w-8 h-8 text-blue-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">Connect Your Wallet</h3>
          <p className="text-gray-600 mb-4">
            Connect your wallet to enable x402 grocery payments on Base network
          </p>
          <button
            onClick={connect}
            className="inline-flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <ShoppingCartIcon className="w-5 h-5 mr-2" />
            Connect Wallet
          </button>
        </div>
      </div>
    )
  }

  if (paymentStep === 'processing') {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="text-center">
          <div className="mx-auto w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mb-4 animate-pulse">
            <ClockIcon className="w-8 h-8 text-blue-600" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 mb-2">
            Processing x402 {paymentMethod === 'sov' ? 'SOVR' : 'USDC'} Payment
          </h3>
          <p className="text-gray-600 mb-4">
            Your grocery order payment is being processed via x402 protocol...
          </p>
          <div className="flex items-center justify-center space-x-2 text-sm text-blue-600">
            <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce"></div>
            <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
            <div className="w-2 h-2 bg-blue-600 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
          </div>
        </div>
      </div>
    )
  }

  if (paymentStep === 'completed') {
    return (
      <div className="bg-green-50 rounded-lg border border-green-200 p-6">
        <div className="text-center">
          <div className="mx-auto w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
            <CheckCircleIcon className="w-8 h-8 text-green-600" />
          </div>
          <h3 className="text-lg font-semibold text-green-900 mb-2">Payment Successful!</h3>
          <p className="text-green-700 mb-4">
            Your grocery order payment of {amount} {paymentMethod.toUpperCase()} has been processed successfully.
          </p>
          {txHash && (
            <div className="text-sm text-green-600">
              Transaction Hash: <span className="font-mono">{txHash}</span>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (paymentStep === 'error') {
    return (
      <div className="bg-red-50 rounded-lg border border-red-200 p-6">
        <div className="text-center">
          <div className="mx-auto w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mb-4">
            <ExclamationTriangleIcon className="w-8 h-8 text-red-600" />
          </div>
          <h3 className="text-lg font-semibold text-red-900 mb-2">Payment Failed</h3>
          <p className="text-red-700 mb-4">
            There was an issue processing your x402 payment. Please try again.
          </p>
          <button
            onClick={() => setPaymentStep('initiate')}
            className="inline-flex items-center px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
      <div className="text-center">
        <div className="mx-auto w-16 h-16 bg-blue-100 rounded-full flex items-center justify-center mb-4">
          <CogIcon className="w-8 h-8 text-blue-600" />
        </div>
        <h3 className="text-lg font-semibold text-gray-900 mb-2">Choose Payment Method</h3>
        <p className="text-gray-600 mb-6">
          Select your preferred payment method for your {storeName} grocery order
        </p>
      </div>

      {/* Payment Method Selector */}
      <div className="bg-gray-50 rounded-lg p-4 mb-6">
        <h4 className="text-sm font-medium text-gray-900 mb-3">Payment Options</h4>
        <div className="space-y-3">
          <label className="flex items-center space-x-3 cursor-pointer">
            <input
              type="radio"
              name="paymentMethod"
              value="usdc"
              checked={paymentMethod === 'usdc'}
              onChange={(e) => setPaymentMethod(e.target.value as 'usdc' | 'sov')}
              className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500"
            />
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-900">USDC (Recommended)</span>
                <span className="text-xs text-gray-500">Instant, Gasless</span>
              </div>
              <p className="text-xs text-gray-600">Pay with USD Coin via x402 protocol</p>
            </div>
          </label>
          
          <label className="flex items-center space-x-3 cursor-pointer">
            <input
              type="radio"
              name="paymentMethod"
              value="sov"
              checked={paymentMethod === 'sov'}
              onChange={(e) => setPaymentMethod(e.target.value as 'usdc' | 'sov')}
              disabled={!sovTokenAddress}
              className="w-4 h-4 text-blue-600 border-gray-300 focus:ring-blue-500 disabled:opacity-50"
            />
            <div className="flex-1">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-900 flex items-center">
                  SOVR Tokens
                  {sovTokenAddress && (
                    <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800">
                      Available
                    </span>
                  )}
                </span>
                <span className="text-xs text-gray-500">Gasless, Compliant</span>
              </div>
              <p className="text-xs text-gray-600">
                {sovTokenAddress 
                  ? 'Pay with SOVR tokens • $5K limit • Smart contract secured'
                  : 'SOVR token payment not available'
                }
              </p>
            </div>
          </label>
        </div>
      </div>

      {/* Order Summary */}
      <div className="bg-gray-50 rounded-lg p-4 mb-6">
        <div className="flex justify-between items-center mb-2">
          <span className="text-gray-600">Order ID:</span>
          <span className="font-mono text-sm">{orderId}</span>
        </div>
        <div className="flex justify-between items-center mb-2">
          <span className="text-gray-600">Amount:</span>
          <span className="font-semibold">{amount} {paymentMethod === 'sov' ? 'SOVR' : 'USDC'}</span>
        </div>
        <div className="flex justify-between items-center mb-2">
          <span className="text-gray-600">Store:</span>
          <span className="font-medium">{storeName}</span>
        </div>
        <div className="flex justify-between items-center">
          <span className="text-gray-600">Network:</span>
          <span className="font-medium">Base</span>
        </div>
      </div>

      {/* Payment Benefits */}
      <div className={`rounded-lg p-4 mb-6 ${
        paymentMethod === 'sov' ? 'bg-purple-50 border border-purple-200' : 'bg-green-50 border border-green-200'
      }`}>
        <div className="flex items-start space-x-2">
          <ShieldCheckIcon className={`w-5 h-5 mt-0.5 ${
            paymentMethod === 'sov' ? 'text-purple-600' : 'text-green-600'
          }`} />
          <div>
            <p className={`text-sm font-medium ${
              paymentMethod === 'sov' ? 'text-purple-900' : 'text-green-900'
            }`}>
              {paymentMethod === 'sov' ? 'SOVR Token Benefits' : 'x402 Protocol Benefits'}
            </p>
            <ul className={`text-xs mt-1 space-y-1 ${
              paymentMethod === 'sov' ? 'text-purple-700' : 'text-green-700'
            }`}>
              {paymentMethod === 'sov' ? (
                <>
                  <li>• Smart contract secured payments</li>
                  <li>• $5,000 transaction limit enforcement</li>
                  <li>• Grocery compliance and tracking</li>
                  <li>• Volume-based spending analytics</li>
                  <li>• Zero gas fees via x402</li>
                </>
              ) : (
                <>
                  <li>• Instant settlement (2-3 seconds)</li>
                  <li>• Zero processing fees</li>
                  <li>• No chargebacks</li>
                  <li>• Full compliance with food delivery regulations</li>
                </>
              )}
            </ul>
          </div>
        </div>
      </div>

      {/* Payment Button */}
      <button
        onClick={handleX402Payment}
        disabled={isProcessing || (paymentMethod === 'sov' && !sovTokenAddress)}
        className={`w-full py-3 px-4 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition-colors flex items-center justify-center space-x-2 ${
          paymentMethod === 'sov' ? 'bg-purple-600 hover:bg-purple-700' : 'bg-blue-600 hover:bg-blue-700'
        }`}
      >
        <ShoppingCartIcon className="w-5 h-5" />
        <span>Pay {amount} {paymentMethod === 'sov' ? 'SOVR' : 'USDC'} with x402</span>
      </button>

      <p className="text-xs text-gray-500 text-center mt-2">
        By clicking "Pay", you authorize the transfer of {amount} {paymentMethod.toUpperCase()} to the store
        {paymentMethod === 'sov' && (
          <span className="block mt-1 text-purple-600 font-medium">
            Includes smart contract compliance and grocery tracking
          </span>
        )}
      </p>
    </div>
  )
}