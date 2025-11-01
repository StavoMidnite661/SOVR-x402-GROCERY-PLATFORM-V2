import React, { useState } from 'react'
import { CheckCircleIcon, ArrowRightIcon } from '@heroicons/react/24/outline'
import { useWallet } from '../contexts/WalletContext'
import { toast } from 'react-hot-toast'

const steps = [
  {
    id: 1,
    title: 'Connect Your Wallet',
    description: 'Connect your Web3 wallet to get started',
    completed: false
  },
  {
    id: 2,
    title: 'Complete KYC',
    description: 'Verify your identity for compliance',
    completed: false
  },
  {
    id: 3,
    title: 'Set Up Integrations',
    description: 'Connect your favorite platforms',
    completed: false
  },
  {
    id: 4,
    title: 'Configure Settings',
    description: 'Customize your preferences',
    completed: false
  }
]

export default function Onboarding() {
  const { connect } = useWallet()
  const [currentStep, setCurrentStep] = useState(1)
  const [completedSteps, setCompletedSteps] = useState<number[]>([])

  const handleConnectWallet = async () => {
    try {
      await connect()
      setCompletedSteps([...completedSteps, 1])
      setCurrentStep(2)
      toast.success('Wallet connected successfully!')
    } catch (error) {
      toast.error('Failed to connect wallet')
    }
  }

  const handleCompleteStep = (stepId: number) => {
    if (!completedSteps.includes(stepId)) {
      setCompletedSteps([...completedSteps, stepId])
    }
    if (stepId < steps.length) {
      setCurrentStep(stepId + 1)
    }
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div className="text-center">
          <div className="w-16 h-16 bg-gradient-to-br from-blue-600 to-purple-600 rounded-xl flex items-center justify-center mx-auto mb-6">
            <span className="text-white font-bold text-xl">S</span>
          </div>
          <h2 className="text-3xl font-bold text-gray-900">Welcome to SOVR</h2>
          <p className="mt-2 text-gray-600">
            Let's get you set up in just a few steps
          </p>
        </div>

        <div className="space-y-4">
          {steps.map((step, index) => {
            const isCompleted = completedSteps.includes(step.id)
            const isCurrent = currentStep === step.id
            const isAccessible = index === 0 || completedSteps.includes(steps[index - 1].id)

            return (
              <div
                key={step.id}
                className={`p-4 rounded-lg border-2 transition-all ${
                  isCompleted
                    ? 'border-green-500 bg-green-50'
                    : isCurrent
                    ? 'border-blue-500 bg-blue-50'
                    : isAccessible
                    ? 'border-gray-200 bg-white'
                    : 'border-gray-100 bg-gray-50'
                }`}
              >
                <div className="flex items-center space-x-4">
                  <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
                    isCompleted
                      ? 'bg-green-500'
                      : isCurrent
                      ? 'bg-blue-500'
                      : 'bg-gray-300'
                  }`}>
                    {isCompleted ? (
                      <CheckCircleIcon className="w-5 h-5 text-white" />
                    ) : (
                      <span className="text-white font-semibold">{step.id}</span>
                    )}
                  </div>
                  <div className="flex-1">
                    <h3 className={`font-semibold ${
                      isCompleted || isCurrent ? 'text-gray-900' : 'text-gray-500'
                    }`}>
                      {step.title}
                    </h3>
                    <p className={`text-sm ${
                      isCompleted || isCurrent ? 'text-gray-600' : 'text-gray-400'
                    }`}>
                      {step.description}
                    </p>
                  </div>
                  {isCurrent && isAccessible && (
                    <button
                      onClick={() => handleConnectWallet()}
                      className="flex items-center space-x-1 px-3 py-1 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm"
                    >
                      <span>Start</span>
                      <ArrowRightIcon className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        <div className="text-center">
          <p className="text-sm text-gray-500">
            Complete all steps to unlock full platform access
          </p>
        </div>
      </div>
    </div>
  )
}
