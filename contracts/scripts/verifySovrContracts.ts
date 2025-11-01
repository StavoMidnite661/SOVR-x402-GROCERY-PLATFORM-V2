import { ethers } from "hardhat";
import { existsSync } from "fs";
import { join } from "path";

/**
 * SOVR Token Economics Contracts Verification Script
 * 
 * This script verifies the deployed contracts on Etherscan
 * It reads deployment information and generates verification commands
 */
async function main() {
  console.log("🔍 SOVR Token Economics Contracts Verification Helper\n");

  // Get network info
  const network = await ethers.provider.getNetwork();
  console.log(`🌐 Network: ${network.name} (Chain ID: ${network.chainId})\n`);

  // Find the latest deployment file
  const deploymentsDir = join(__dirname, '../deployments');
  const latestDeploymentPath = join(deploymentsDir, 'latest.json');

  if (!existsSync(latestDeploymentPath)) {
    console.log("❌ No deployment file found. Please run the deployment script first.");
    console.log(`   Expected file: ${latestDeploymentPath}`);
    process.exit(1);
  }

  const deploymentInfo = require(latestDeploymentPath);
  
  console.log("📋 Deployment Information:");
  console.log(`   Network: ${deploymentInfo.network}`);
  console.log(`   Chain ID: ${deploymentInfo.chainId}`);
  console.log(`   Timestamp: ${deploymentInfo.timestamp}`);
  console.log(`   Deployer: ${deploymentInfo.deployer}\n`);

  if (network.chainId === 1337 || network.chainId === 31337) {
    console.log("⚠️  Local network detected. Etherscan verification is not available.");
    console.log("   Use 'npx hardhat node' for local testing with multiple accounts.\n");
    return;
  }

  console.log("📝 Etherscan Verification Commands:");
  console.log("=".repeat(60));
  console.log("Copy and run these commands to verify contracts on Etherscan:\n");

  // Generate verification commands
  const verifyCommands = [
    {
      name: "TimeLock",
      contract: deploymentInfo.contracts.TimeLock,
      args: deploymentInfo.contracts.TimeLock.constructorArgs
    },
    {
      name: "SecureMultisigWallet", 
      contract: deploymentInfo.contracts.SecureMultisigWallet,
      args: deploymentInfo.contracts.SecureMultisigWallet.constructorArgs
    },
    {
      name: "ComplianceValidator",
      contract: deploymentInfo.contracts.ComplianceValidator,
      args: deploymentInfo.contracts.ComplianceValidator.constructorArgs
    },
    {
      name: "SOVRToken (Implementation)",
      contract: deploymentInfo.contracts.SOVRToken,
      args: deploymentInfo.contracts.SOVRToken.constructorArgs
    },
    {
      name: "TrustFiduciary",
      contract: deploymentInfo.contracts.TrustFiduciary,
      args: deploymentInfo.contracts.TrustFiduciary.constructorArgs
    },
    {
      name: "TreasuryManager",
      contract: deploymentInfo.contracts.TreasuryManager,
      args: deploymentInfo.contracts.TreasuryManager.constructorArgs
    },
    {
      name: "SettlementOrchestrator",
      contract: deploymentInfo.contracts.SettlementOrchestrator,
      args: deploymentInfo.contracts.SettlementOrchestrator.constructorArgs
    },
    {
      name: "UUPSProxy",
      contract: deploymentInfo.contracts.UUPSProxy,
      args: deploymentInfo.contracts.UUPSProxy.constructorArgs
    }
  ];

  // Generate individual verification commands
  verifyCommands.forEach((item, index) => {
    const argsString = item.args.map(arg => {
      if (typeof arg === 'string') {
        return `"${arg}"`;
      } else if (Array.isArray(arg)) {
        return JSON.stringify(arg);
      } else {
        return arg.toString();
      }
    }).join(' ');

    const command = `npx hardhat verify --network ${network.name} ${item.contract.address} ${argsString}`;
    console.log(`# ${item.name}`);
    console.log(command);
    console.log();
  });

  // Also generate a batch script
  console.log("\n📄 Batch Verification Script:");
  console.log("=".repeat(60));
  
  const batchScript = `#!/bin/bash
# SOVR Contracts Verification Script

NETWORK="${network.name}"
echo "Verifying SOVR Token Economics Contracts on \\$NETWORK"
echo "================================================"

${verifyCommands.map((item, index) => {
  const argsString = item.args.map(arg => {
    if (typeof arg === 'string') {
      return `"${arg}"`;
    } else if (Array.isArray(arg)) {
      return JSON.stringify(arg);
    } else {
      return arg.toString();
    }
  }).join(' ');

  return `
echo "Verifying ${item.name}..."
npx hardhat verify --network \\$NETWORK ${item.contract.address} ${argsString}
echo "✅ ${item.name} verification submitted"
sleep 2`;
}).join('\n')}

echo "================================================"
echo "✅ All verification commands submitted!"
echo "Check verification status on Etherscan in a few minutes."
`;

  console.log(batchScript);

  // Save batch script to file
  const scriptPath = join(__dirname, `verify-${network.name}.sh`);
  const fs = require('fs');
  fs.writeFileSync(scriptPath, batchScript);
  console.log(`\n💾 Batch verification script saved to: ${scriptPath}`);
  console.log(`   Run: chmod +x ${scriptPath} && ./${scriptPath}`);

  // Print contract addresses summary
  console.log("\n📋 Contract Addresses Summary:");
  console.log("=".repeat(60));
  Object.entries(deploymentInfo.contracts).forEach(([name, contract]) => {
    console.log(`${name.padEnd(25)}: ${contract.address}`);
  });

  // Print verification status tracker
  console.log("\n📊 Verification Status Tracker:");
  console.log("=".repeat(60));
  console.log("Status | Contract Name           | Etherscan Link");
  console.log("-------|-------------------------|----------------------------------------");
  
  verifyCommands.forEach((item) => {
    const etherscanUrl = `https://${network.name === 'mainnet' ? '' : network.name + '.'}etherscan.io/address/${item.contract.address}`;
    console.log(`⏳     | ${item.name.padEnd(25)} | ${etherscanUrl}`);
  });

  console.log("\n🔍 Verification Tips:");
  console.log("   1. Wait for the contract deployment to be confirmed on-chain");
  console.log("   2. Run verification commands one by one to avoid rate limiting");
  console.log("   3. If verification fails, wait a few minutes and try again");
  console.log("   4. Check that constructor arguments match exactly");
  console.log("   5. Ensure your Etherscan API key is set in hardhat.config.ts");

  console.log("\n⚠️  Important Notes:");
  console.log("   - Contracts must be verified individually");
  console.log("   - UUPS Proxy implementation is the same as SOVR Token");
  console.log("   - Some contracts may take longer to verify than others");
  console.log("   - If verification fails, check the contract source code matches exactly");

  console.log("\n✅ Verification helper completed successfully!");
}

// Execute verification helper
if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("❌ Verification helper failed:", error);
      process.exit(1);
    });
}

export default main;