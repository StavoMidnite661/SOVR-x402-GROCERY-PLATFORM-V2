import { ethers } from "hardhat";
import { upgrades } from "hardhat";

async function main() {
  console.log("🚀 Starting deployment of fixed smart contracts...\n");

  // Get signers
  const [deployer, owner1, owner2, owner3] = await ethers.getSigners();
  console.log(`👤 Deploying with account: ${deployer.address}`);
  console.log(`💰 Account balance: ${ethers.utils.formatEther(await deployer.getBalance())} ETH\n`);

  // Network info
  const network = await ethers.provider.getNetwork();
  console.log(`🌐 Network: ${network.name} (Chain ID: ${network.chainId})\n`);

  // Deploy FixedTimeLock
  console.log("📦 Deploying FixedTimeLock...");
  const initialDelay = 24 * 60 * 60; // 24 hours in seconds
  
  const FixedTimeLock = await ethers.getContractFactory("FixedTimeLock");
  const fixedTimeLock = await FixedTimeLock.deploy(initialDelay);
  await fixedTimeLock.deployed();
  
  console.log(`✅ FixedTimeLock deployed at: ${fixedTimeLock.address}`);
  console.log(`   Initial delay: ${initialDelay / (60 * 60)} hours\n`);

  // Deploy SecureMultiSigWallet
  console.log("📦 Deploying SecureMultiSigWallet...");
  
  const SecureMultiSigWallet = await ethers.getContractFactory("SecureMultiSigWallet");
  const secureMultiSigWallet = await SecureMultiSigWallet.deploy(
    [owner1.address, owner2.address, owner3.address],
    2 // threshold
  );
  await secureMultiSigWallet.deployed();
  
  console.log(`✅ SecureMultiSigWallet deployed at: ${secureMultiSigWallet.address}`);
  console.log(`   Owners: ${owner1.address}, ${owner2.address}, ${owner3.address}`);
  console.log(`   Threshold: 2\n`);

  // Deploy SampleUpgradeableContract
  console.log("📦 Deploying SampleUpgradeableContract (implementation)...");
  
  const SampleUpgradeableContract = await ethers.getContractFactory("SampleUpgradeableContract");
  const sampleContract = await SampleUpgradeableContract.deploy();
  await sampleContract.deployed();
  
  console.log(`✅ SampleUpgradeableContract (implementation) deployed at: ${sampleContract.address}`);

  // Deploy SecureUUPSProxy
  console.log("📦 Deploying SecureUUPSProxy...");
  
  const SecureUUPSProxy = await ethers.getContractFactory("SecureUUPSProxy");
  const secureUUPSProxy = await SecureUUPSProxy.deploy(
    sampleContract.address,
    deployer.address,
    "1.0.0" // initial version
  );
  await secureUUPSProxy.deployed();
  
  console.log(`✅ SecureUUPSProxy deployed at: ${secureUUPSProxy.address}`);
  console.log(`   Admin: ${deployer.address}`);
  console.log(`   Initial version: 1.0.0`);
  console.log(`   Implementation: ${sampleContract.address}\n`);

  // Initialize the proxied contract
  console.log("🔧 Initializing proxied contract...");
  const proxiedContract = SampleUpgradeableContract.attach(secureUUPSProxy.address);
  
  try {
    await proxiedContract.initialize(
      deployer.address,
      "SOVR System Contract",
      "1.0.0"
    );
    console.log(`✅ Proxied contract initialized successfully\n`);
  } catch (error) {
    console.log(`⚠️  Proxied contract might already be initialized: ${error}\n`);
  }

  // Send some test ETH to contracts for testing
  console.log("💰 Sending test ETH to contracts...");
  
  const testAmount = ethers.utils.parseEther("10.0");
  await deployer.sendTransaction({
    to: secureMultiSigWallet.address,
    value: testAmount
  });
  
  await deployer.sendTransaction({
    to: secureUUPSProxy.address,
    value: testAmount.div(2)
  });
  
  console.log(`✅ Sent ${ethers.utils.formatEther(testAmount)} ETH to SecureMultiSigWallet`);
  console.log(`✅ Sent ${ethers.utils.formatEther(testAmount.div(2))} ETH to SecureUUPSProxy\n`);

  // Verify deployment configuration
  console.log("🔍 Verifying deployment configuration...\n");

  // Check FixedTimeLock
  console.log("FixedTimeLock:");
  console.log(`  - Owner: ${await fixedTimeLock.owner()}`);
  console.log(`  - Delay: ${await fixedTimeLock.getDelay()} seconds`);
  console.log(`  - Min Delay: ${await fixedTimeLock.MINIMUM_DELAY()} seconds`);
  console.log(`  - Max Delay: ${await fixedTimeLock.MAXIMUM_DELAY()} seconds`);
  console.log(`  - Grace Period: ${await fixedTimeLock.GRACE_PERIOD()} seconds\n`);

  // Check SecureMultiSigWallet
  console.log("SecureMultiSigWallet:");
  console.log(`  - Owner: ${await secureMultiSigWallet.owner()}`);
  console.log(`  - Threshold: ${await secureMultiSigWallet.threshold()}`);
  console.log(`  - Owner Count: ${await secureMultiSigWallet.getOwnerCount()}`);
  console.log(`  - Is Owner (owner1): ${await secureMultiSigWallet.isOwner(owner1.address)}`);
  console.log(`  - Is Owner (owner2): ${await secureMultiSigWallet.isOwner(owner2.address)}`);
  console.log(`  - Is Owner (owner3): ${await secureMultiSigWallet.isOwner(owner3.address)}`);
  console.log(`  - Balance: ${ethers.utils.formatEther(await ethers.provider.getBalance(secureMultiSigWallet.address))} ETH\n`);

  // Check SecureUUPSProxy
  console.log("SecureUUPSProxy:");
  console.log(`  - Implementation: ${await secureUUPSProxy.getImplementation()}`);
  console.log(`  - Version: ${await secureUUPSProxy.getVersion()}`);
  console.log(`  - Is Initialized: ${await secureUUPSProxy.isInitialized()}`);
  console.log(`  - Balance: ${ethers.utils.formatEther(await ethers.provider.getBalance(secureUUPSProxy.address))} ETH\n`);

  // Get contract info from proxied contract
  console.log("SampleUpgradeableContract (proxied):");
  try {
    const [name, val, balance, isPaused] = await proxiedContract.getInfo();
    console.log(`  - Contract Name: ${name}`);
    console.log(`  - Current Value: ${val}`);
    console.log(`  - Balance: ${ethers.utils.formatEther(balance)} ETH`);
    console.log(`  - Is Paused: ${isPaused}`);
    
    const [version, count, admin] = await proxiedContract.getUpgradeInfo();
    console.log(`  - Version: ${version}`);
    console.log(`  - Upgrade Count: ${count}`);
    console.log(`  - Admin: ${admin}\n`);
  } catch (error) {
    console.log(`  - Error getting info: ${error}\n`);
  }

  // Save deployment information
  const deploymentInfo = {
    network: network.name,
    chainId: network.chainId,
    timestamp: new Date().toISOString(),
    contracts: {
      FixedTimeLock: {
        address: fixedTimeLock.address,
        initialDelay: initialDelay,
        owner: await fixedTimeLock.owner()
      },
      SecureMultiSigWallet: {
        address: secureMultiSigWallet.address,
        owners: [owner1.address, owner2.address, owner3.address],
        threshold: 2,
        owner: await secureMultiSigWallet.owner()
      },
      SampleUpgradeableContract: {
        address: sampleContract.address,
        type: "implementation"
      },
      SecureUUPSProxy: {
        address: secureUUPSProxy.address,
        admin: deployer.address,
        initialVersion: "1.0.0",
        implementation: sampleContract.address
      }
    },
    deployer: deployer.address,
    transactionHashes: {
      FixedTimeLock: fixedTimeLock.deployTransaction.hash,
      SecureMultiSigWallet: secureMultiSigWallet.deployTransaction.hash,
      SampleUpgradeableContract: sampleContract.deployTransaction.hash,
      SecureUUPSProxy: secureUUPSProxy.deployTransaction.hash
    }
  };

  console.log("💾 Deployment Summary:");
  console.log(JSON.stringify(deploymentInfo, null, 2));

  // Verify contracts on Etherscan (if not on localhost)
  if (network.chainId !== 1337 && network.chainId !== 31337) {
    console.log("\n📝 To verify contracts on Etherscan, run:");
    console.log(`npx hardhat verify --network ${network.name} ${fixedTimeLock.address} ${initialDelay}`);
    console.log(`npx hardhat verify --network ${network.name} ${secureMultiSigWallet.address} ${JSON.stringify([owner1.address, owner2.address, owner3.address])} 2`);
    console.log(`npx hardhat verify --network ${network.name} ${sampleContract.address}`);
    console.log(`npx hardhat verify --network ${network.name} ${secureUUPSProxy.address} ${sampleContract.address} ${deployer.address} "1.0.0"`);
  }

  console.log("\n🎉 Deployment completed successfully!");
  console.log("\n📋 Next Steps:");
  console.log("1. Run tests: npm run test");
  console.log("2. Check test coverage: npm run test:coverage");
  console.log("3. Verify contracts on Etherscan (if on testnet/mainnet)");
  console.log("4. Set up proper governance procedures");
  console.log("5. Configure monitoring and alerting");
  
  return deploymentInfo;
}

// Execute deployment
if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("❌ Deployment failed:", error);
      process.exit(1);
    });
}

export default main;
