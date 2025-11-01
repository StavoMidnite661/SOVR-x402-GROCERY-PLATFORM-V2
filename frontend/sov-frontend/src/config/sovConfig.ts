export const SOVR_CONFIG = {
  CONTRACT_ADDRESS: '0x1234567890abcdef1234567890abcdef12345678',
  CONTRACT_ABI: [
    {
      "inputs": [
        {"name": "name_", "type": "string"},
        {"name": "symbol_", "type": "string"},
        {"name": "initialSupply_", "type": "uint256"},
        {"name": "initialRecipients", "type": "address[]"},
        {"name": "recipientAmounts", "type": "uint256[]"}
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
    },
    {
      "anonymous": false,
      "inputs": [
        {"indexed": true, "name": "payer", "type": "address"},
        {"indexed": true, "name": "payee", "type": "address"},
        {"indexed": false, "name": "amount", "type": "uint256"},
        {"indexed": true, "name": "orderId", "type": "string"},
        {"indexed": false, "name": "groceryCategories", "type": "uint256"},
        {"indexed": false, "name": "compliancePassed", "type": "bool"}
      ],
      "name": "GroceryPaymentProcessed",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {"indexed": true, "name": "payer", "type": "address"},
        {"indexed": true, "name": "payee", "type": "address"},
        {"indexed": false, "name": "amount", "type": "uint256"},
        {"indexed": true, "name": "orderId", "type": "string"},
        {"indexed": false, "name": "reason", "type": "string"}
      ],
      "name": "ComplianceCheckPassed",
      "type": "event"
    },
    {
      "inputs": [
        {"name": "_to", "type": "address"},
        {"name": "_amount", "type": "uint256"},
        {"name": "_orderId", "type": "string"},
        {"name": "_groceryCategories", "type": "uint256"}
      ],
      "name": "processGroceryPayment",
      "outputs": [{"type": "bool"}],
      "stateMutability": "nonpayable",
      "type": "function"
    }
  ],
  NETWORK: 'base',
  MAX_TRANSACTION_AMOUNT: 5000,
  GAS_LESS_PAYMENT: true,
  X402_INTEGRATION: true
}

export const PAYMENT_METHODS = {
  USDC: 'usdc',
  SOVR: 'sov',
  ETH: 'eth'
}

export const GROCERY_CATEGORIES = {
  FRUITS: 1,
  VEGETABLES: 2,
  DAIRY: 4,
  MEAT: 8,
  PANTRY: 16,
  BEVERAGES: 32
}