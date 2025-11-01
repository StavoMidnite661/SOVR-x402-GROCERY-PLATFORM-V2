# Agent Deployment Checklist - SOVR x402 Platform

## 🎯 Goal
Deploy the complete SOVR x402 Grocery Payment Platform in 30 minutes or less.

---

## ✅ Pre-Deployment Setup (5 minutes)

### Required Accounts & APIs
- [ ] **MetaMask Wallet** installed and funded with testnet ETH
- [ ] **Supabase Account** at https://supabase.com
- [ ] **Base Sepolia Faucet** funded: https://faucets.chain.link/base-sepolia
- [ ] **RPC Provider** account (Alchemy/Infura - free tier is fine)

### Getting Your Private Key
1. Open MetaMask → Settings → Security & Privacy → "Reveal Seed Phrase"
2. Copy your seed phrase (12 words)
3. Use this to derive private key: https://vanity-eth.tk/
4. **NEVER share your private key publicly**

### Required API Keys (Free Tier)
- **BaseScan API Key**: https://basescan.org/apis (free)
- **Infura/Alchemy**: Free RPC endpoints

---

## 🚀 STEP 1: Smart Contract Deployment (10 minutes)

### 1.1 Initialize Contract Project
```bash
# Create and setup contract directory
mkdir sov-contract && cd sov-contract
npm init -y
npm install @openzeppelin/contracts hardhat @nomicfoundation/hardhat-toolbox @nomiclabs/hardhat-ethers
npx hardhat init
```

### 1.2 Configure Contract Files
**Copy these files to your contract directory:**
- `SOVRGroceryToken.sol` → `contracts/SOVRGroceryToken.sol`
- `hardhat.config.js` → `hardhat.config.js`
- `deploy.js` → `scripts/deploy.js`
- `package.json` → `package.json` (overwrite existing)

### 1.3 Setup Environment
```bash
# Create .env file
cp .env.template .env

# Edit .env with your credentials:
# PRIVATE_KEY=your_actual_private_key
# BASESCAN_API_KEY=your_actual_api_key
```

### 1.4 Deploy Contract
```bash
# Compile and deploy to Base Sepolia (testnet)
npx hardhat compile
npx hardhat run scripts/deploy.js --network baseSepolia
```

**Expected Output:**
```
✅ SOVRGroceryToken deployed to: 0x1234567890123456789012345678901234567890
Network: baseSepolia
⏳ Waiting for block confirmations...
✅ Contract verified successfully!
💾 Deployment info saved to deployment-info.json
```

**⚠️ IMPORTANT**: Save the contract address (0x1234567890123456789012345678901234567890)!

---

## 🚀 STEP 2: Supabase Backend Setup (8 minutes)

### 2.1 Create Supabase Project
1. Go to https://supabase.com/dashboard
2. Click "New Project"
3. Fill in:
   - **Organization**: Your account
   - **Name**: `sov-grocery-x402`
   - **Database Password**: `SuperSecurePassword123!` (save it!)
   - **Region**: Choose closest to users
4. Click "Create new project"

### 2.2 Get Project Credentials
Wait 2 minutes for project to initialize, then go to Settings → API:
```
PROJECT URL: https://abcdefghijk.supabase.co
ANON KEY: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SERVICE KEY: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9... (keep secret!)
PROJECT ID: abcdefghijk
```

### 2.3 Install Supabase CLI
```bash
# Install Supabase CLI
npm install -g @supabase/cli

# Login to Supabase
npx supabase login

# Link your project (replace with your project ID)
npx supabase link --project-ref abcdefghijk
```

### 2.4 Deploy Backend Infrastructure
```bash
# Apply database schema
npx supabase db push

# Deploy edge functions
npx supabase functions deploy x402-processor
npx supabase functions deploy sov-processor  
npx supabase functions deploy grocery-analytics

# Verify deployment
npx supabase functions list
```

**Expected Output:**
```
x402-processor
sov-processor
grocery-analytics
```

---

## 🚀 STEP 3: Frontend Configuration & Deployment (5 minutes)

### 3.1 Setup Frontend Environment
```bash
# Get the frontend code (already deployed)
# Just update the configuration with your contract address and Supabase credentials

# Create .env file in the frontend directory:
REACT_APP_SUPABASE_URL=https://abcdefghijk.supabase.co
REACT_APP_SOVR_CONTRACT_ADDRESS=0x1234567890123456789012345678901234567890
REACT_APP_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### 3.2 Build and Deploy
```bash
# Install dependencies (if needed)
npm install

# Build production version
npm run build

# Deploy using the provided deployment tools
# Or upload build/ folder to your hosting service
```

---

## 🚀 STEP 4: Testing & Verification (5 minutes)

### 4.1 Test Smart Contract
1. Go to https://sepolia.basescan.org/
2. Search your contract address
3. Verify contract is deployed and verified ✅

### 4.2 Test x402 Backend
```bash
# Test edge function
curl -X POST https://abcdefghijk.supabase.co/functions/v1/x402-processor \
  -H "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..." \
  -H "Content-Type: application/json" \
  -d '{"test": true}'
```

**Expected Response**: `{"status": "ok", "message": "x402 processor is ready"}`

### 4.3 Test Frontend
1. Open your deployed frontend URL
2. Click "Connect Wallet"
3. Select Base Sepolia network
4. Verify payment interface loads

### 4.4 End-to-End Test
1. Connect MetaMask to Base Sepolia
2. Go to https://basescan.org/faucet and get test ETH
3. Test the payment flow
4. Check dashboard for transaction data

---

## 🚨 Common Issues & Quick Fixes

### Contract Deployment Fails
```bash
# Error: "insufficient funds for gas * price + value"
# Solution: Get more testnet ETH from faucet
# Error: "Already Verified"
# Solution: Contract already verified, continue
```

### Supabase Functions Fail
```bash
# Error: "Authentication failed"
# Solution: Check your API keys are correct
# Error: "Function timeout"
# Solution: Increase function timeout in Supabase settings
```

### Frontend Won't Load
```bash
# Error: "Contract not found"
# Solution: Check contract address is correct
# Error: "Network not supported"
# Solution: Switch MetaMask to Base Sepolia
```

---

## ✅ Success Checklist

- [ ] Smart contract deployed and verified on Base Sepolia ✅
- [ ] Contract address saved and shared ✅
- [ ] Supabase project created and configured ✅
- [ ] Database schema applied ✅
- [ ] Edge functions deployed and working ✅
- [ ] Frontend built and deployed ✅
- [ ] Environment variables configured ✅
- [ ] Payment flow tested end-to-end ✅

---

## 🎉 You're Done!

Your SOVR x402 Grocery Payment Platform is now live! 

**Platform URL**: [Your deployed URL]
**Contract Address**: `0x1234567890123456789012345678901234567890`
**Backend**: Supabase edge functions deployed ✅

**Next Steps:**
- Share the platform URL with users
- Monitor transaction logs in Supabase dashboard
- Add more grocery categories and features
- Deploy to Base Mainnet when ready for production

---

*Deployment completed in under 30 minutes! 🚀*