import React, { useState, useEffect } from 'react'
import { 
  ShieldCheckIcon,
  DocumentTextIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
  XCircleIcon,
  UserIcon,
  BanknotesIcon,
  GlobeAltIcon
} from '@heroicons/react/24/outline'
import { useAppStore } from '../store/appStore'
import { cn } from '../lib/utils'

const complianceChecks = [
  {
    id: '1',
    type: 'KYC',
    status: 'verified',
    score: 95,
    date: '2025-01-10',
    details: 'Identity verified successfully'
  },
  {
    id: '2',
    type: 'AML',
    status: 'passed',
    score: 88,
    date: '2025-01-12',
    details: 'No suspicious activity detected'
  },
  {
    id: '3',
    type: 'OFAC',
    status: 'passed',
    score: 100,
    date: '2025-01-12',
    details: 'Not on sanctions list'
  },
  {
    id: '4',
    type: 'PCI DSS',
    status: 'pending',
    score: 0,
    date: '2025-01-15',
    details: 'In progress'
  },
  {
    id: '5',
    type: 'Travel Rule',
    status: 'passed',
    score: 92,
    date: '2025-01-14',
    details: 'Threshold not exceeded'
  }
]

const regulatoryFrameworks = [
  {
    name: 'PCI DSS v4.0.1',
    status: 'compliant',
    score: 98,
    requirements: 'All 12 requirements met',
    lastAudit: '2025-01-10'
  },
  {
    name: 'AML/BSA',
    status: 'compliant',
    score: 95,
    requirements: 'Customer Due Diligence complete',
    lastAudit: '2025-01-08'
  },
  {
    name: 'FinCEN',
    status: 'compliant',
    score: 93,
    requirements: 'SAR filing automated',
    lastAudit: '2025-01-05'
  },
  {
    name: 'MiCA',
    status: 'in-progress',
    score: 78,
    requirements: 'Whitepaper review pending',
    lastAudit: '2025-01-12'
  }
]

export default function Compliance() {
  const { wallet } = useAppStore()
  const [activeTab, setActiveTab] = useState('overview')
  const [complianceScore, setComplianceScore] = useState(0)

  useEffect(() => {
    // Calculate overall compliance score
    const passedChecks = complianceChecks.filter(check => 
      check.status === 'verified' || check.status === 'passed'
    ).length
    const totalChecks = complianceChecks.length
    setComplianceScore(Math.round((passedChecks / totalChecks) * 100))
  }, [])

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'verified':
      case 'passed':
      case 'compliant':
        return <CheckCircleIcon className="w-5 h-5 text-green-600" />
      case 'pending':
      case 'in-progress':
        return <ClockIcon className="w-5 h-5 text-yellow-600" />
      case 'failed':
      case 'non-compliant':
        return <XCircleIcon className="w-5 h-5 text-red-600" />
      default:
        return <ClockIcon className="w-5 h-5 text-gray-600" />
    }
  }

  const getStatusBadge = (status: string) => {
    const baseClasses = "px-2 py-1 rounded-full text-xs font-medium"
    switch (status) {
      case 'verified':
      case 'passed':
      case 'compliant':
        return cn(baseClasses, "bg-green-100 text-green-800")
      case 'pending':
      case 'in-progress':
        return cn(baseClasses, "bg-yellow-100 text-yellow-800")
      case 'failed':
      case 'non-compliant':
        return cn(baseClasses, "bg-red-100 text-red-800")
      default:
        return cn(baseClasses, "bg-gray-100 text-gray-800")
    }
  }

  const tabs = [
    { id: 'overview', name: 'Overview', icon: ShieldCheckIcon },
    { id: 'kyc', name: 'KYC/Identity', icon: UserIcon },
    { id: 'aml', name: 'AML/Sanctions', icon: ExclamationTriangleIcon },
    { id: 'reports', name: 'Reports', icon: DocumentTextIcon },
  ]

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Compliance Center</h1>
        <p className="text-gray-600 mt-1">
          Monitor and manage regulatory compliance across all frameworks
        </p>
      </div>

      {/* Overall Score */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 mb-2">Overall Compliance Score</h2>
            <div className="flex items-center space-x-4">
              <div className="text-3xl font-bold text-gray-900">{complianceScore}%</div>
              <div className={cn(
                "px-3 py-1 rounded-full text-sm font-medium",
                complianceScore >= 90 ? "bg-green-100 text-green-800" :
                complianceScore >= 70 ? "bg-yellow-100 text-yellow-800" :
                "bg-red-100 text-red-800"
              )}>
                {complianceScore >= 90 ? 'Excellent' :
                 complianceScore >= 70 ? 'Good' : 'Needs Attention'}
              </div>
            </div>
            <p className="text-sm text-gray-600 mt-2">
              Last updated: {new Date().toLocaleDateString()}
            </p>
          </div>
          <div className="text-right">
            <ShieldCheckIcon className="w-16 h-16 text-blue-600" />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="-mb-px flex space-x-8">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "flex items-center space-x-2 py-4 px-1 border-b-2 font-medium text-sm",
                activeTab === tab.id
                  ? "border-blue-500 text-blue-600"
                  : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
              )}
            >
              <tab.icon className="w-5 h-5" />
              <span>{tab.name}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Compliance Checks */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200">
            <div className="p-6 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">Recent Compliance Checks</h3>
            </div>
            <div className="divide-y divide-gray-200">
              {complianceChecks.map((check) => (
                <div key={check.id} className="p-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-4">
                      <div className="flex-shrink-0">
                        {getStatusIcon(check.status)}
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <h4 className="font-semibold text-gray-900">{check.type}</h4>
                          <span className={getStatusBadge(check.status)}>
                            {check.status}
                          </span>
                        </div>
                        <p className="text-sm text-gray-600 mt-1">{check.details}</p>
                        <p className="text-xs text-gray-500 mt-1">Score: {check.score}% • {check.date}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-medium text-gray-900">
                        {check.score}%
                      </div>
                      <div className="w-20 bg-gray-200 rounded-full h-2 mt-1">
                        <div 
                          className="bg-blue-600 h-2 rounded-full" 
                          style={{ width: `${check.score}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Regulatory Frameworks */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200">
            <div className="p-6 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">Regulatory Framework Status</h3>
            </div>
            <div className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {regulatoryFrameworks.map((framework, index) => (
                  <div key={index} className="border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h4 className="font-semibold text-gray-900">{framework.name}</h4>
                      <span className={getStatusBadge(framework.status)}>
                        {framework.status}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600 mb-3">{framework.requirements}</p>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-500">Score: {framework.score}%</span>
                      <span className="text-gray-500">Last audit: {framework.lastAudit}</span>
                    </div>
                    <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
                      <div 
                        className={cn(
                          "h-2 rounded-full",
                          framework.score >= 90 ? "bg-green-600" :
                          framework.score >= 70 ? "bg-yellow-600" : "bg-red-600"
                        )}
                        style={{ width: `${framework.score}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'kyc' && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Know Your Customer (KYC)</h3>
          <div className="space-y-4">
            <div className="border border-gray-200 rounded-lg p-4">
              <div className="flex items-center space-x-3 mb-2">
                <UserIcon className="w-5 h-5 text-blue-600" />
                <span className="font-medium">Identity Verification</span>
                <span className={getStatusBadge('verified')}>Verified</span>
              </div>
              <p className="text-sm text-gray-600">
                Your identity has been successfully verified using government-issued documentation.
              </p>
            </div>
            <div className="border border-gray-200 rounded-lg p-4">
              <div className="flex items-center space-x-3 mb-2">
                <BanknotesIcon className="w-5 h-5 text-green-600" />
                <span className="font-medium">Source of Funds</span>
                <span className={getStatusBadge('verified')}>Verified</span>
              </div>
              <p className="text-sm text-gray-600">
                Source of funds documentation has been reviewed and approved.
              </p>
            </div>
            <div className="border border-gray-200 rounded-lg p-4">
              <div className="flex items-center space-x-3 mb-2">
                <GlobeAltIcon className="w-5 h-5 text-purple-600" />
                <span className="font-medium">Business Verification</span>
                <span className={getStatusBadge('pending')}>In Progress</span>
              </div>
              <p className="text-sm text-gray-600">
                Business entity verification is currently being processed.
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'aml' && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Anti-Money Laundering (AML)</h3>
          <div className="space-y-4">
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <div className="flex items-center space-x-2 mb-2">
                <CheckCircleIcon className="w-5 h-5 text-green-600" />
                <span className="font-medium text-green-900">OFAC Sanctions Check</span>
              </div>
              <p className="text-sm text-green-700">
                No matches found in OFAC sanctions database. Last checked: {new Date().toLocaleDateString()}
              </p>
            </div>
            <div className="bg-green-50 border border-green-200 rounded-lg p-4">
              <div className="flex items-center space-x-2 mb-2">
                <CheckCircleIcon className="w-5 h-5 text-green-600" />
                <span className="font-medium text-green-900">Transaction Monitoring</span>
              </div>
              <p className="text-sm text-green-700">
                All transactions are automatically monitored for suspicious patterns.
              </p>
            </div>
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
              <div className="flex items-center space-x-2 mb-2">
                <ClockIcon className="w-5 h-5 text-yellow-600" />
                <span className="font-medium text-yellow-900">Enhanced Due Diligence</span>
              </div>
              <p className="text-sm text-yellow-700">
                Enhanced monitoring applied to high-value transactions over $10,000.
              </p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'reports' && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6">
          <h3 className="text-lg font-semibold text-gray-900 mb-4">Compliance Reports</h3>
          <div className="space-y-4">
            <div className="border border-gray-200 rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-medium text-gray-900">Monthly Compliance Report</h4>
                  <p className="text-sm text-gray-600">January 2025 • PDF</p>
                </div>
                <button className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                  Download
                </button>
              </div>
            </div>
            <div className="border border-gray-200 rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-medium text-gray-900">AML Transaction Report</h4>
                  <p className="text-sm text-gray-600">December 2024 • PDF</p>
                </div>
                <button className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                  Download
                </button>
              </div>
            </div>
            <div className="border border-gray-200 rounded-lg p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-medium text-gray-900">PCI DSS Compliance Certificate</h4>
                  <p className="text-sm text-gray-600">Valid until March 2025 • PDF</p>
                </div>
                <button className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700">
                  Download
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Actions */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
        <h3 className="text-lg font-semibold text-blue-900 mb-4">Quick Actions</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button className="flex items-center space-x-2 p-3 bg-white rounded-lg border border-blue-200 hover:bg-blue-50">
            <DocumentTextIcon className="w-5 h-5 text-blue-600" />
            <span className="text-sm font-medium text-blue-900">Generate Report</span>
          </button>
          <button className="flex items-center space-x-2 p-3 bg-white rounded-lg border border-blue-200 hover:bg-blue-50">
            <UserIcon className="w-5 h-5 text-blue-600" />
            <span className="text-sm font-medium text-blue-900">Update KYC</span>
          </button>
          <button className="flex items-center space-x-2 p-3 bg-white rounded-lg border border-blue-200 hover:bg-blue-50">
            <ExclamationTriangleIcon className="w-5 h-5 text-blue-600" />
            <span className="text-sm font-medium text-blue-900">Flag Transaction</span>
          </button>
        </div>
      </div>
    </div>
  )
}
