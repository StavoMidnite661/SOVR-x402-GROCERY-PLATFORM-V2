import React from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { 
  HomeIcon, 
  ShoppingCartIcon, 
  ArrowsRightLeftIcon,
  CreditCardIcon,
  ShieldCheckIcon,
  PuzzlePieceIcon,
  Cog6ToothIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  TruckIcon
} from '@heroicons/react/24/outline'
import { useAppStore } from '../../store/appStore'
import { cn } from '../../lib/utils'

const navigation = [
  {
    name: 'Dashboard',
    href: '/dashboard',
    icon: HomeIcon,
    description: 'Grocery payment overview',
  },
  {
    name: 'Wallet',
    href: '/wallet',
    icon: ShoppingCartIcon,
    description: 'Grocery wallet & USDC funds',
  },
  {
    name: 'Orders',
    href: '/transactions',
    icon: TruckIcon,
    description: 'InstaCart order history',
  },
  {
    name: 'Payments',
    href: '/payments',
    icon: CreditCardIcon,
    description: 'x402 grocery payments',
  },
  {
    name: 'Compliance',
    href: '/compliance',
    icon: ShieldCheckIcon,
    description: 'Food delivery KYC & AML',
  },
  {
    name: 'Integrations',
    href: '/integrations',
    icon: PuzzlePieceIcon,
    description: 'InstaCart & store connections',
  },
  {
    name: 'Settings',
    href: '/settings',
    icon: Cog6ToothIcon,
    description: 'Payment preferences',
  },
]

export default function Sidebar() {
  const { sidebarOpen, toggleSidebar, wallet } = useAppStore()
  const location = useLocation()

  return (
    <div className="flex flex-col h-screen bg-white border-r border-gray-200 shadow-sm">
      {/* Logo and Brand */}
      <div className="flex items-center justify-between h-16 px-4 border-b border-gray-200">
        <div className="flex items-center">
          <div className="flex-shrink-0">
            <div className="w-8 h-8 bg-gradient-to-br from-green-600 to-blue-600 rounded-lg flex items-center justify-center">
              <ShoppingCartIcon className="w-5 h-5 text-white" />
            </div>
          </div>
          {sidebarOpen && (
            <div className="ml-3">
              <h1 className="text-xl font-bold text-gray-900">GROCERY</h1>
              <p className="text-xs text-gray-500">x402 Payments</p>
            </div>
          )}
        </div>
        
        {/* Collapse Button */}
        <button
          onClick={toggleSidebar}
          className="p-2 rounded-lg hover:bg-gray-100 transition-colors"
        >
          {sidebarOpen ? (
            <ChevronLeftIcon className="w-5 h-5 text-gray-600" />
          ) : (
            <ChevronRightIcon className="w-5 h-5 text-gray-600" />
          )}
        </button>
      </div>

      {/* Wallet Status */}
      {wallet && sidebarOpen && (
        <div className="px-4 py-3 border-b border-gray-200">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center">
              <ShoppingCartIcon className="w-4 h-4 text-green-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-900 truncate">
                {wallet.address.slice(0, 6)}...{wallet.address.slice(-4)}
              </p>
              <p className="text-xs text-gray-500">
                {parseFloat(wallet.balance).toFixed(4)} ETH • Grocery Ready
              </p>
            </div>
            <div className="flex-shrink-0">
              <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse"></div>
            </div>
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 px-4 py-4 space-y-2 overflow-y-auto">
        {navigation.map((item) => {
          const isActive = location.pathname === item.href
          
          return (
            <NavLink
              key={item.name}
              to={item.href}
              className={cn(
                'group flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-all duration-200',
                isActive
                  ? 'bg-blue-50 text-blue-700 border-r-2 border-blue-700'
                  : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
              )}
            >
              <item.icon
                className={cn(
                  'flex-shrink-0 w-5 h-5 transition-colors',
                  isActive ? 'text-blue-700' : 'text-gray-400 group-hover:text-gray-600'
                )}
              />
              {sidebarOpen && (
                <div className="ml-3 flex-1">
                  <div className="flex items-center justify-between">
                    <span>{item.name}</span>
                  </div>
                  {!isActive && (
                    <p className="text-xs text-gray-500 mt-0.5">
                      {item.description}
                    </p>
                  )}
                </div>
              )}
            </NavLink>
          )
        })}
      </nav>

      {/* Footer */}
      {sidebarOpen && (
        <div className="px-4 py-4 border-t border-gray-200">
          <div className="flex items-center space-x-2 text-xs text-gray-500">
            <div className="w-2 h-2 bg-green-400 rounded-full"></div>
            <span>System Online</span>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            v{import.meta.env.VITE_APP_VERSION || '1.0.0'}
          </p>
        </div>
      )}
    </div>
  )
}
