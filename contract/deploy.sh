#!/bin/bash

# SOVR x402 Platform Deployment Script
# This script automates the smart contract deployment process

echo "🚀 SOVR x402 Grocery Payment Platform Deployment"
echo "=================================================="

# Check if .env file exists
if [ ! -f .env ]; then
    echo "❌ Error: .env file not found!"
    echo "Please copy .env.template to .env and fill in your credentials"
    exit 1
fi

# Load environment variables
source .env

# Check required variables
if [ -z "$PRIVATE_KEY" ] || [ "$PRIVATE_KEY" = "your_metamask_private_key_here" ]; then
    echo "❌ Error: PRIVATE_KEY not configured in .env"
    exit 1
fi

if [ -z "$BASESCAN_API_KEY" ] || [ "$BASESCAN_API_KEY" = "your_basescan_api_key_here" ]; then
    echo "❌ Error: BASESCAN_API_KEY not configured in .env"
    exit 1
fi

echo "✅ Environment configuration verified"
echo "Network: ${NETWORK:-baseSepolia}"
echo "Deploying from: $(echo $PRIVATE_KEY | cut -c1-6)...$(echo $PRIVATE_KEY | tail -c4)"

# Step 1: Compile contracts
echo ""
echo "📦 Step 1: Compiling smart contracts..."
npx hardhat compile

if [ $? -ne 0 ]; then
    echo "❌ Compilation failed"
    exit 1
fi

echo "✅ Contracts compiled successfully"

# Step 2: Deploy contract
echo ""
echo "🚀 Step 2: Deploying SOVRGroceryToken contract..."
echo "This will deploy to: ${NETWORK:-baseSepolia}"
echo "Network ID: $(npx hardhat run scripts/deploy.js --network ${NETWORK:-baseSepolia} --dry-run 2>/dev/null | grep "chainId" | cut -d: -f3 || echo "84532")"

npx hardhat run scripts/deploy.js --network ${NETWORK:-baseSepolia}

if [ $? -ne 0 ]; then
    echo "❌ Deployment failed"
    exit 1
fi

echo ""
echo "🎉 Deployment completed successfully!"
echo ""
echo "📋 Next Steps:"
echo "1. Copy contract address from deployment-info.json"
echo "2. Update frontend .env with contract address"
echo "3. Run Supabase backend deployment"
echo "4. Build and deploy frontend"

# Display deployment info if available
if [ -f "deployment-info.json" ]; then
    echo ""
    echo "📊 Deployment Information:"
    cat deployment-info.json
fi