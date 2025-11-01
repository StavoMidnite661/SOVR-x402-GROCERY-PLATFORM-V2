import React, { useState } from 'react'
import { 
  WalletIcon, 
  ShieldCheckIcon, 
  ChartBarIcon, 
  CreditCardIcon,
  ArrowRightIcon,
  ExclamationCircleIcon
} from '@heroicons/react/24/outline'
import { useWallet } from '../contexts/WalletContext'

const features = [
  {
    icon: WalletIcon,
    title: 'Multi-Chain Wallet',
    description: 'Manage assets across Ethereum, Base, and other networks seamlessly'
  },
  {
    icon: ShieldCheckIcon,
    title: 'Compliance First',
    description: 'Built-in PCI DSS, AML/KYC, and FinCEN compliance automation'
  },
  {
    icon: CreditCardIcon,
    title: 'Universal Payments',
    description: 'Accept payments from crypto, cards, bank transfers, and more'
  },
  {
    icon: ChartBarIcon,
    title: 'Real-time Analytics',
    description: 'Track transactions, compliance status, and business metrics'
  }
]

const LoginSimple: React.FC = () => {
  const { connect, isConnected } = useWallet()
  const [isConnecting, setIsConnecting] = useState(false)

  const handleConnectWallet = async () => {
    setIsConnecting(true)
    try {
      await connect()
    } catch (error) {
      console.error('Failed to connect wallet:', error)
    } finally {
      setIsConnecting(false)
    }
  }

  const handleAddBaseNetwork = () => {
    console.log('Add Base Network clicked')
  }

  return (
    <div className="min-h-screen">
      <div className="flex">
        {/* Left Side - Branding */}
        <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-blue-900/80 via-purple-900/70 to-indigo-900/80"></div>
          <div className="absolute inset-0 bg-black bg-opacity-20"></div>
          <div className="relative z-10 flex flex-col justify-center px-12 text-white">
            <div className="mb-8">
              <div className="flex items-center space-x-3 mb-6">
                <div className="w-12 h-12 bg-white bg-opacity-20 rounded-xl flex items-center justify-center">
                  <WalletIcon className="w-8 h-8" />
                </div>
                <div>
                  <h1 className="text-3xl font-bold">SOVR</h1>
                  <p className="text-blue-100">Financial Platform</p>
                </div>
              </div>
              <h2 className="text-4xl font-bold mb-4">
                The Future of
                <br />
                <span className="text-yellow-300">Compliant Finance</span>
              </h2>
              <p className="text-xl text-blue-100 mb-8">
                Connect your wallet to access a fully compliant, multi-chain financial platform with built-in regulatory automation.
              </p>
            </div>

            {/* Features Grid */}
            <div className="grid grid-cols-2 gap-6">
              {features.map((feature, index) => (
                <div key={index} className="bg-white bg-opacity-10 rounded-lg p-4 backdrop-blur-sm">
                  <feature.icon className="w-8 h-8 mb-3 text-yellow-300" />
                  <h3 className="font-semibold mb-2">{feature.title}</h3>
                  <p className="text-sm text-blue-100">{feature.description}</p>
                </div>
              ))}
            </div>
          </div>
          
          {/* Animated Background Elements */}
          <div className="absolute top-10 right-10 w-20 h-20 bg-yellow-300 bg-opacity-20 rounded-full animate-pulse"></div>
          <div className="absolute bottom-20 right-32 w-32 h-32 bg-white bg-opacity-10 rounded-full animate-pulse delay-1000"></div>
          <div className="absolute top-1/2 right-20 w-16 h-16 bg-purple-300 bg-opacity-20 rounded-full animate-pulse delay-500"></div>
        </div>

        {/* Right Side - Login Form */}
        <div className="w-full lg:w-1/2 flex flex-col justify-center px-8 lg:px-16">
          <div className="max-w-md mx-auto w-full">
            {/* Mobile Logo */}
            <div className="lg:hidden flex items-center space-x-3 mb-8">
              <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-purple-600 rounded-lg flex items-center justify-center">
                <WalletIcon className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white">SOVR</h1>
                <p className="text-sm text-blue-200">Financial Platform</p>
              </div>
            </div>

            <div className="text-center mb-8">
              <h2 className="text-3xl font-bold text-white mb-2">Welcome to SOVR</h2>
              <p className="text-blue-200">
                Connect your wallet to access the most advanced compliant financial platform
              </p>
            </div>

            {/* Glass Morphism Container */}
            <div className="backdrop-blur-lg bg-white/10 rounded-2xl border border-white/20 p-6 shadow-2xl mb-6">
              {/* Main Connect Button */}
              <div className="mb-6">
                <button
                  onClick={handleConnectWallet}
                  disabled={isConnecting}
                  className="w-full flex items-center justify-center space-x-3 px-6 py-4 rounded-lg font-semibold text-lg transition-all duration-200 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 transform hover:scale-105 shadow-lg hover:shadow-xl text-white disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
                >
                  <WalletIcon className="w-6 h-6" />
                  <span>{isConnecting ? 'Connecting...' : 'Connect Wallet'}</span>
                  {!isConnecting && <ArrowRightIcon className="w-5 h-5" />}
                </button>
              </div>

              {/* Network Info */}
              <div className="mb-6 p-4 bg-yellow-900/20 border border-yellow-500/30 rounded-lg backdrop-blur-sm">
                <div className="flex items-start space-x-3">
                  <ExclamationCircleIcon className="w-5 h-5 text-yellow-400 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-yellow-300">Network Information</h3>
                    <p className="text-sm text-yellow-200 mt-1">
                      Connect to Base Sepolia testnet for development. Mainnet support available.
                    </p>
                    <button
                      onClick={handleAddBaseNetwork}
                      className="mt-2 text-sm text-yellow-300 underline hover:text-yellow-200"
                    >
                      Add Base Network
                    </button>
                  </div>
                </div>
              </div>

              {/* Security Notice */}
              <div className="bg-white/10 rounded-lg p-4 backdrop-blur-sm border border-white/20">
                <div className="flex items-start space-x-3">
                  <ShieldCheckIcon className="w-5 h-5 text-green-400 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">Security & Compliance</h3>
                    <p className="text-sm text-blue-200 mt-1">
                      Your wallet connects directly to blockchain networks. We never store private keys. 
                      All transactions comply with PCI DSS, AML/KYC, and FinCEN regulations.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="text-center mt-8 text-sm text-blue-200">
              <p>
                By connecting your wallet, you agree to our{' '}
                <a href="#" className="text-blue-300 hover:text-blue-200 underline">
                  Terms of Service
                </a>{' '}
                and{' '}
                <a href="#" className="text-blue-300 hover:text-blue-200 underline">
                  Privacy Policy
                </a>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default LoginSimple