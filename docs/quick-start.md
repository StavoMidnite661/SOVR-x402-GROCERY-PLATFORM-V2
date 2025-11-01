# Quick Start Setup Script

## 🚀 Rapid Deployment Checklist

### Before You Start (5 minutes)
- [ ] Get MetaMask wallet with testnet ETH
- [ ] Create Supabase account
- [ ] Get RPC provider URL (Alchemy/Infura)
- [ ] Clone/download the SOVR platform code

### Step 1: Smart Contract (10 minutes)
```bash
# 1. Setup contract project
mkdir sov-contract && cd sov-contract
npm init -y && npm install @openzeppelin/contracts hardhat @nomicfoundation/hardhat-toolbox

# 2. Create deployment script
echo 'const hre = require("hardhat");
async function main() {
  const SOVRGroceryToken = await hre.ethers.getContractFactory("SOVRGroceryToken");
  const token = await SOVRGroceryToken.deploy("0x0000000000000000000000000000000000000000", "SOVR-x402");
  await token.deployed();
  console.log("SOVRGroceryToken deployed to:", token.address);
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});' > scripts/deploy.js

# 3. Configure hardhat.config.js with your RPC and private key
# 4. Deploy
npx hardhat compile
npx hardhat run scripts/deploy.js --network baseSepolia
```
**Save the contract address!**

### Step 2: Supabase Setup (5 minutes)
```bash
# 1. Create Supabase project at supabase.com
# 2. Install CLI and login
npm install -g @supabase/cli
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_ID
```

### Step 3: Backend Deployment (10 minutes)
```bash
# 1. Apply database schema
npx supabase db push

# 2. Deploy edge functions
npx supabase functions deploy x402-processor
npx supabase functions deploy sov-processor
npx supabase functions deploy grocery-analytics
```

### Step 4: Frontend Configuration (5 minutes)
```bash
# 1. Update .env with your credentials
REACT_APP_SUPABASE_URL=https://your-project.supabase.co
REACT_APP_SOVR_CONTRACT_ADDRESS=0xYourContractAddress
REACT_APP_SUPABASE_ANON_KEY=your-anon-key

# 2. Build and deploy
npm run build
# Deploy to Vercel/Netlify or use provided deployment tool
```

### Step 5: Test Everything (5 minutes)
- [ ] Connect MetaMask to Base Sepolia
- [ ] Test x402 payment flow
- [ ] Test SOVR token payment
- [ ] Verify dashboard shows transactions

**Total Time: ~30 minutes** 🎯

---

## 🆘 Emergency Fixes

### If Smart Contract Deploy Fails
```bash
# Check gas price and try again
npx hardhat run scripts/deploy.js --network baseSepolia --gas-limit 3000000
```

### If Edge Functions Fail
```bash
# Redeploy with verbose logging
npx supabase functions deploy x402-processor --no-verify-jwt
```

### If Frontend Won't Build
```bash
# Clear cache and reinstall
rm -rf node_modules package-lock.json
npm install
npm run build
```

---

## 📱 Quick Links
- **Supabase Dashboard**: https://supabase.com/dashboard
- **Base Faucet**: https://faucets.chain.link/base-sepolia
- **Etherscan Base**: https://basescan.org
- **Platform Status**: Check deployed URL

**Need help? Check the detailed guide in `deployment-guide.md`**