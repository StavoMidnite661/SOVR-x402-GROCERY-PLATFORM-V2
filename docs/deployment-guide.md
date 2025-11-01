# SOVR x402 Grocery Payment Platform - Complete Deployment Guide

## 📋 Overview
This guide will help you deploy the complete SOVR x402 Grocery Payment Platform from scratch, including smart contracts, backend infrastructure, and frontend.

## 🎯 What You're Deploying
- **Smart Contract**: SOVRGroceryToken (ERC-20 with grocery-specific features)
- **Backend**: x402 payment processing with Supabase edge functions
- **Frontend**: React-based grocery payment dashboard
- **Integration**: Complete x402 + SOVR token payment flow

---

## 📋 Prerequisites

### 1. Required Accounts & APIs
- [ ] **MetaMask Wallet** (for contract deployment)
- [ ] **Supabase Account** (https://supabase.com)
- [ ] **Base Network Access** (Sepolia for testing, Mainnet for production)
- [ ] **RPC Provider** (Alchemy, Infura, or similar)

### 2. Development Environment
```bash
# Install required tools
npm install -g @supabase/cli
npm install -g hardhat
npm install -g @openzeppelin/contracts

# Alternative package managers
yarn global add @supabase/cli hardhat @openzeppelin/contracts
pnpm add -g @supabase/cli hardhat @openzeppelin/contracts
```

---

## 🔧 STEP 1: Smart Contract Deployment

### 1.1 Setup Smart Contract Project
```bash
# Create new directory for smart contract
mkdir sov-contract && cd sov-contract
npm init -y

# Install dependencies
npm install @openzeppelin/contracts hardhat @nomicfoundation/hardhat-toolbox

# Initialize Hardhat
npx hardhat init
```

### 1.2 Configure Hardhat
**Create `hardhat.config.js`:**
```javascript
require("@nomicfoundation/hardhat-toolbox");
require("@nomiclabs/hardhat-ethers");

module.exports = {
  solidity: "0.8.20",
  networks: {
    sepolia: {
      url: "YOUR_ALCHEMY_OR_INFURA_URL",
      accounts: ["YOUR_PRIVATE_KEY"] // MetaMask private key
    },
    baseSepolia: {
      url: "https://sepolia.base.org",
      accounts: ["YOUR_PRIVATE_KEY"]
    },
    base: {
      url: "https://mainnet.base.org",
      accounts: ["YOUR_PRIVATE_KEY"]
    }
  }
};
```

### 1.3 Deploy Smart Contract
```bash
# Compile contracts
npx hardhat compile

# Deploy to Base Sepolia (for testing)
npx hardhat run scripts/deploy.js --network baseSepolia

# Deploy to Base Mainnet (for production)
npx hardhat run scripts/deploy.js --network base
```

**Save the contract address** - you'll need this for frontend configuration!

---

## 🔧 STEP 2: Supabase Setup

### 2.1 Create Supabase Project
1. Go to https://supabase.com/dashboard
2. Click "New Project"
3. Choose organization
4. Enter project details:
   - **Name**: `sov-grocery-x402`
   - **Database Password**: Create strong password (save it!)
   - **Region**: Choose closest to your users

### 2.2 Get Supabase Credentials
Go to Project Settings → API:
- **Project URL**: `https://your-project-id.supabase.co`
- **Anon/Public Key**: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`
- **Service Role Key**: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...` (keep secret!)

### 2.3 Install Supabase CLI
```bash
# Login to Supabase
npx supabase login

# Link your project
npx supabase link --project-ref YOUR_PROJECT_ID
```

---

## 🔧 STEP 3: Backend Deployment (Edge Functions)

### 3.1 Setup Backend Project
Create directory structure:
```
backend/
├── supabase/
│   ├── functions/
│   │   ├── x402-processor/
│   │   │   └── index.ts
│   │   ├── sov-processor/
│   │   │   └── index.ts
│   │   └── grocery-analytics/
│   │       └── index.ts
│   └── migrations/
│       └── 001_initial_schema.sql
```

### 3.2 Deploy Database Schema
```bash
# Apply migrations
npx supabase db push

# Verify tables created
npx supabase db diff
```

### 3.3 Deploy Edge Functions
```bash
# Deploy all edge functions
npx supabase functions deploy x402-processor
npx supabase functions deploy sov-processor
npx supabase functions deploy grocery-analytics

# Verify deployment
npx supabase functions list
```

### 3.4 Configure Environment Variables
In Supabase Dashboard → Settings → Edge Functions:
```
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org
SOVR_CONTRACT_ADDRESS=0xYourDeployedContractAddress
X402_COMPLIANCE_ENABLED=true
```

---

## 🔧 STEP 4: Frontend Deployment

### 4.1 Setup Frontend Project
```bash
# Create new React project
npx create-react-app sov-frontend --template typescript
cd sov-frontend

# Install additional dependencies
npm install ethers @supabase/supabase-js
```

### 4.2 Configure Environment
**Create `.env` file:**
```env
# Supabase Configuration
REACT_APP_SUPABASE_URL=https://your-project-id.supabase.co
REACT_APP_SUPABASE_ANON_KEY=your-anon-key

# Contract Configuration
REACT_APP_SOVR_CONTRACT_ADDRESS=0xYourDeployedContractAddress
REACT_APP_BASE_NETWORK_ID=8453  // Base Mainnet
REACT_APP_BASE_SEPOLIA_NETWORK_ID=84532  // Base Sepolia

# x402 Configuration
REACT_APP_X402_ENABLED=true
```

### 4.3 Update Frontend Code
Key files to modify:
- **Contract Address**: Update in `src/config/contracts.ts`
- **Supabase Client**: Configure in `src/lib/supabase.ts`
- **x402 Integration**: Verify in `src/components/X402Payment.tsx`

### 4.4 Build and Deploy
```bash
# Build production version
npm run build

# Deploy to hosting service (Vercel, Netlify, etc.)
# Or use the deployment tools provided
```

---

## 🔧 STEP 5: Configuration & Integration

### 5.1 Update Contract Configuration
In your frontend, update the contract address:
```typescript
// src/config/contracts.ts
export const SOVR_CONTRACT_ADDRESS = "0xYOUR_DEPLOYED_CONTRACT_ADDRESS"
```

### 5.2 Verify Smart Contract Events
Check that these events are working:
- `GroceryPaymentProcessed`
- `ComplianceCheckPassed`
- `ComplianceCheckFailed`

### 5.3 Test Payment Flow
1. Connect MetaMask to Base network
2. Get some test ETH from Base Sepolia faucet
3. Test x402 payment flow
4. Verify smart contract interaction

---

## 🔧 STEP 6: Testing & Verification

### 6.1 Smart Contract Tests
```bash
# Run contract tests
npx hardhat test

# Test specific functions
npx hardhat console --network baseSepolia
```

### 6.2 Backend Tests
```bash
# Test edge functions
curl -X POST https://your-project-id.supabase.co/functions/v1/x402-processor \
  -H "Authorization: Bearer YOUR_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"test": "data"}'
```

### 6.3 Frontend Tests
1. **Wallet Connection**: Verify MetaMask connects properly
2. **Payment Flow**: Test x402 payment processing
3. **SOVR Integration**: Test SOVR token payments
4. **Dashboard**: Verify analytics display correctly

### 6.4 End-to-End Testing
1. Make test grocery payment with USDC
2. Make test grocery payment with SOVR tokens
3. Verify transactions appear in dashboard
4. Check smart contract events
5. Confirm compliance checks work

---

## 🚨 Troubleshooting Common Issues

### Smart Contract Issues
- **Out of Gas**: Increase gas limit in deployment script
- **Network Mismatch**: Ensure you're on correct network (Base vs Sepolia)
- **Contract Not Found**: Verify contract address is correct

### Supabase Issues
- **Authentication Error**: Check API keys are correct
- **Function Timeout**: Increase function timeout in settings
- **RLS Policy Errors**: Verify Row Level Security policies

### Frontend Issues
- **MetaMask Not Connecting**: Check network configuration
- **Contract Call Failures**: Verify ABI and contract address
- **x402 Payment Fails**: Check backend function logs

---

## 📞 Support & Resources

### Useful Links
- [x402 Protocol Documentation](https://docs.x402.org)
- [Supabase Documentation](https://supabase.com/docs)
- [Hardhat Documentation](https://hardhat.org/docs)
- [OpenZeppelin Contracts](https://docs.openzeppelin.com/contracts)

### Getting Help
1. Check browser console for errors
2. Review Supabase function logs
3. Verify smart contract deployment status
4. Test API endpoints with curl

---

## ✅ Checklist for Completion

- [ ] Smart contract deployed and verified
- [ ] Supabase project created and configured
- [ ] Database schema applied successfully
- [ ] Edge functions deployed and accessible
- [ ] Frontend built and deployed
- [ ] Environment variables configured
- [ ] Payment flow tested end-to-end
- [ ] Dashboard analytics working
- [ ] Smart contract events tracking
- [ ] Compliance checks functioning

**🎉 Congratulations! Your SOVR x402 Grocery Payment Platform is now live!**

---

*Need help with any specific step? Check the logs and error messages for detailed debugging information.*