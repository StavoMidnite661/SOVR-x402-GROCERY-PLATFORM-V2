import React from 'react'
import { PuzzlePieceIcon, PlusIcon, Cog6ToothIcon, CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline'

const integrations = [
  {
    id: '1',
    name: 'Shopify',
    category: 'E-commerce',
    status: 'connected',
    lastSync: '2 hours ago',
    description: 'Connect your Shopify store for automatic payment processing',
    icon: '🛒'
  },
  {
    id: '2',
    name: 'Stripe',
    category: 'Payment Gateway',
    status: 'connected',
    lastSync: '5 minutes ago',
    description: 'Process credit card payments with Stripe',
    icon: '💳'
  },
  {
    id: '3',
    name: 'Square POS',
    category: 'Point of Sale',
    status: 'disconnected',
    lastSync: '1 day ago',
    description: 'Connect your Square terminal for in-store payments',
    icon: '🏪'
  },
  {
    id: '4',
    name: 'WooCommerce',
    category: 'E-commerce',
    status: 'pending',
    lastSync: 'Never',
    description: 'WordPress e-commerce integration',
    icon: '🛍️'
  }
]

export default function Integrations() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Integrations</h1>
          <p className="text-gray-600 mt-1">Connect with your favorite platforms and services</p>
        </div>
        <button className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
          <PlusIcon className="w-4 h-4" />
          <span>Add Integration</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {integrations.map((integration) => (
          <div key={integration.id} className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center space-x-3">
                <span className="text-2xl">{integration.icon}</span>
                <div>
                  <h3 className="font-semibold text-gray-900">{integration.name}</h3>
                  <p className="text-sm text-gray-500">{integration.category}</p>
                </div>
              </div>
              <div className={`w-3 h-3 rounded-full ${
                integration.status === 'connected' ? 'bg-green-400' :
                integration.status === 'pending' ? 'bg-yellow-400' : 'bg-red-400'
              }`} />
            </div>
            <p className="text-sm text-gray-600 mb-4">{integration.description}</p>
            <div className="flex items-center justify-between">
              <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                integration.status === 'connected' ? 'bg-green-100 text-green-800' :
                integration.status === 'pending' ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-800'
              }`}>
                {integration.status}
              </span>
              <span className="text-xs text-gray-500">Last sync: {integration.lastSync}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
