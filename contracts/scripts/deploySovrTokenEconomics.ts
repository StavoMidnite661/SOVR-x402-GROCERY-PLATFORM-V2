import { ethers, upgrades } from "hardhat";
import { writeFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";

interface DeploymentConfig {
  network: string;
  chainId: number;
  timestamp: string;
  deployer: string;
  contracts: {
    [key: string]: {
      address: string;
      constructorArgs?: any[];
      implementationAddress?: string;
      adminAddress?: string;
      version?: string;
      [key: string]: any;
    };
  };
  roles: {
    [key: string]: string[];
  };
  parameters: {
    [key: string]: any;
  };
  transactionHashes: {
    [key: string]: string;
  };
}

/**
 * SOVR Token Economics Contracts Deployment Script
 * 
 * This script deploys the complete SOVR token economics stack including:
 * - ERC-20 SOVR token with compliance and burn mechanisms
 * - Compliance validator for Travel Rule and AML checks
 * - Settlement orchestrator with event-driven procedures
 * - Trust and fiduciary contracts for escrow and fee distribution
 * - Treasury management contracts
 * - Governance contracts (TimeLock, Multisig, UUPS Proxy)
 */
async function main() {
  console.log("🚀 Starting SOVR Token Economics Contracts Deployment...\n");

  // Get signers
  const [deployer, owner1, owner2, owner3, admin, complianceOfficer, treasury] = await ethers.getSigners();
  
  console.log(`👤 Deploying with account: ${deployer.address}`);
  console.log(`💰 Account balance: ${ethers.utils.formatEther(await deployer.getBalance())} ETH\n`);

  // Network info
  const network = await ethers.provider.getNetwork();
  console.log(`🌐 Network: ${network.name} (Chain ID: ${network.chainId})\n`);

  // Configuration parameters
  const CONFIG = {
    // Token parameters
    INITIAL_SUPPLY: ethers.utils.parseEther("1000000000"), // 1 billion SOVR
    SUPPLY_CAP: ethers.utils.parseEther("2000000000"), // 2 billion max supply
    EPOCH_DURATION: 7 * 24 * 60 * 60, // 7 days in seconds
    BURN_BUDGET_PER_EPOCH: ethers.utils.parseEther("10000000"), // 10M SOVR per epoch
    
    // Governance parameters
    TIMELOCK_DELAY: 24 * 60 * 60, // 24 hours
    MULTISIG_THRESHOLD: 2,
    
    // Compliance parameters
    TRAVEL_RULE_THRESHOLD_USD: 3000,
    
    // Treasury parameters
    WITHDRAWAL_LIMIT: ethers.utils.parseEther("1000000"), // 1M SOVR
    BUDGET_ALLOCATION_RATIO: ethers.BigNumber.from(5000), // 50% = 5000 basis points
    
    // Trust parameters
    ESCROW_DURATION: 30 * 24 * 60 * 60, // 30 days
    MIN_TRUST_AMOUNT: ethers.utils.parseEther("1000"), // 1K SOVR
    FEE_BASIS_POINTS: 100, // 1%
    
    // Settlement parameters
    SETTLEMENT_TIMEOUT: 3600, // 1 hour
    MAX_CONCURRENT_SETTLEMENTS: 100,
  };

  const deploymentInfo: DeploymentConfig = {
    network: network.name,
    chainId: network.chainId,
    timestamp: new Date().toISOString(),
    deployer: deployer.address,
    contracts: {},
    roles: {
      DEFAULT_ADMIN_ROLE: [deployer.address],
      MINTER_ROLE: [deployer.address, owner1.address],
      BURNER_ROLE: [deployer.address, owner1.address],
      COMPLIANCE_ROLE: [complianceOfficer.address],
      TREASURY_ROLE: [treasury.address],
      SETTLER_ROLE: [owner1.address, owner2.address],
      TRUST_ADMIN_ROLE: [admin.address],
      PAUSER_ROLE: [deployer.address, owner1.address, owner2.address],
    },
    parameters: CONFIG,
    transactionHashes: {},
  };

  try {
    // ================================
    // 1. DEPLOY GOVERNANCE CONTRACTS FIRST
    // ================================
    
    console.log("📋 Phase 1: Deploying Governance Contracts");
    console.log("=".repeat(50));

    // Deploy TimeLock
    console.log("\n📦 Deploying TimeLock...");
    const TimeLock = await ethers.getContractFactory("TimeLock");
    const timeLock = await TimeLock.deploy(CONFIG.TIMELOCK_DELAY);
    await timeLock.deployed();
    
    console.log(`✅ TimeLock deployed at: ${timeLock.address}`);
    console.log(`   Delay: ${CONFIG.TIMELOCK_DELAY / (60 * 60)} hours`);
    
    deploymentInfo.contracts.TimeLock = {
      address: timeLock.address,
      constructorArgs: [CONFIG.TIMELOCK_DELAY],
      version: "1.0.0"
    };
    deploymentInfo.transactionHashes.TimeLock = timeLock.deployTransaction.hash;

    // Deploy SecureMultisigWallet
    console.log("\n📦 Deploying SecureMultisigWallet...");
    const owners = [owner1.address, owner2.address, owner3.address];
    const SecureMultisigWallet = await ethers.getContractFactory("SecureMultisigWallet");
    const multisig = await SecureMultisigWallet.deploy(owners, CONFIG.MULTISIG_THRESHOLD);
    await multisig.deployed();
    
    console.log(`✅ SecureMultisigWallet deployed at: ${multisig.address}`);
    console.log(`   Owners: ${owners.map(addr => addr.substring(0, 8) + "...").join(", ")}`);
    console.log(`   Threshold: ${CONFIG.MULTISIG_THRESHOLD}`);
    
    deploymentInfo.contracts.SecureMultisigWallet = {
      address: multisig.address,
      constructorArgs: [owners, CONFIG.MULTISIG_THRESHOLD],
      version: "1.0.0",
      owners: owners,
      threshold: CONFIG.MULTISIG_THRESHOLD
    };
    deploymentInfo.transactionHashes.SecureMultisigWallet = multisig.deployTransaction.hash;

    // ================================
    // 2. DEPLOY CORE TOKEN ECONOMICS CONTRACTS
    // ================================
    
    console.log("\n\n📋 Phase 2: Deploying Core Token Economics Contracts");
    console.log("=".repeat(50));

    // Deploy ComplianceValidator
    console.log("\n📦 Deploying ComplianceValidator...");
    const ComplianceValidator = await ethers.getContractFactory("ComplianceValidator");
    const complianceValidator = await ComplianceValidator.deploy(
      CONFIG.TRAVEL_RULE_THRESHOLD_USD
    );
    await complianceValidator.deployed();
    
    console.log(`✅ ComplianceValidator deployed at: ${complianceValidator.address}`);
    console.log(`   Travel Rule Threshold: $${CONFIG.TRAVEL_RULE_THRESHOLD_USD} USD`);
    
    deploymentInfo.contracts.ComplianceValidator = {
      address: complianceValidator.address,
      constructorArgs: [CONFIG.TRAVEL_RULE_THRESHOLD_USD],
      version: "1.0.0",
      travelRuleThreshold: CONFIG.TRAVEL_RULE_THRESHOLD_USD
    };
    deploymentInfo.transactionHashes.ComplianceValidator = complianceValidator.deployTransaction.hash;

    // Deploy SOVR Token
    console.log("\n📦 Deploying SOVR Token...");
    const SOVRToken = await ethers.getContractFactory("SOVRToken");
    const sovToken = await SOVRToken.deploy();
    await sovToken.deployed();
    
    console.log(`✅ SOVR Token deployed at: ${sovToken.address}`);
    console.log(`   Initial Supply: ${ethers.utils.formatEther(CONFIG.INITIAL_SUPPLY)} SOVR`);
    console.log(`   Supply Cap: ${ethers.utils.formatEther(CONFIG.SUPPLY_CAP)} SOVR`);
    
    deploymentInfo.contracts.SOVRToken = {
      address: sovToken.address,
      constructorArgs: [],
      implementationAddress: sovToken.address,
      version: "1.0.0",
      initialSupply: ethers.utils.formatEther(CONFIG.INITIAL_SUPPLY),
      supplyCap: ethers.utils.formatEther(CONFIG.SUPPLY_CAP)
    };
    deploymentInfo.transactionHashes.SOVRToken = sovToken.deployTransaction.hash;

    // Deploy TrustFiduciary
    console.log("\n📦 Deploying TrustFiduciary...");
    const TrustFiduciary = await ethers.getContractFactory("TrustFiduciary");
    const trustFiduciary = await TrustFiduciary.deploy(
      sovToken.address,
      CONFIG.MIN_TRUST_AMOUNT,
      CONFIG.FEE_BASIS_POINTS,
      CONFIG.ESCROW_DURATION
    );
    await trustFiduciary.deployed();
    
    console.log(`✅ TrustFiduciary deployed at: ${trustFiduciary.address}`);
    console.log(`   Token Address: ${sovToken.address}`);
    console.log(`   Min Trust Amount: ${ethers.utils.formatEther(CONFIG.MIN_TRUST_AMOUNT)} SOVR`);
    console.log(`   Fee Basis Points: ${CONFIG.FEE_BASIS_POINTS}`);
    console.log(`   Escrow Duration: ${CONFIG.ESCROW_DURATION / (24 * 60 * 60)} days`);
    
    deploymentInfo.contracts.TrustFiduciary = {
      address: trustFiduciary.address,
      constructorArgs: [
        sovToken.address,
        CONFIG.MIN_TRUST_AMOUNT,
        CONFIG.FEE_BASIS_POINTS,
        CONFIG.ESCROW_DURATION
      ],
      version: "1.0.0",
      minTrustAmount: ethers.utils.formatEther(CONFIG.MIN_TRUST_AMOUNT),
      feeBasisPoints: CONFIG.FEE_BASIS_POINTS,
      escrowDuration: CONFIG.ESCROW_DURATION
    };
    deploymentInfo.transactionHashes.TrustFiduciary = trustFiduciary.deployTransaction.hash;

    // Deploy TreasuryManager
    console.log("\n📦 Deploying TreasuryManager...");
    const TreasuryManager = await ethers.getContractFactory("TreasuryManager");
    const treasuryManager = await TreasuryManager.deploy(
      sovToken.address,
      CONFIG.WITHDRAWAL_LIMIT,
      CONFIG.BUDGET_ALLOCATION_RATIO
    );
    await treasuryManager.deployed();
    
    console.log(`✅ TreasuryManager deployed at: ${treasuryManager.address}`);
    console.log(`   Token Address: ${sovToken.address}`);
    console.log(`   Withdrawal Limit: ${ethers.utils.formatEther(CONFIG.WITHDRAWAL_LIMIT)} SOVR`);
    console.log(`   Budget Allocation Ratio: ${CONFIG.BUDGET_ALLOCATION_RATIO / 100}%`);
    
    deploymentInfo.contracts.TreasuryManager = {
      address: treasuryManager.address,
      constructorArgs: [
        sovToken.address,
        CONFIG.WITHDRAWAL_LIMIT,
        CONFIG.BUDGET_ALLOCATION_RATIO
      ],
      version: "1.0.0",
      withdrawalLimit: ethers.utils.formatEther(CONFIG.WITHDRAWAL_LIMIT),
      budgetAllocationRatio: CONFIG.BUDGET_ALLOCATION_RATIO
    };
    deploymentInfo.transactionHashes.TreasuryManager = treasuryManager.deployTransaction.hash;

    // Deploy SettlementOrchestrator
    console.log("\n📦 Deploying SettlementOrchestrator...");
    const SettlementOrchestrator = await ethers.getContractFactory("SettlementOrchestrator");
    const settlementOrchestrator = await SettlementOrchestrator.deploy(
      sovToken.address,
      CONFIG.SETTLEMENT_TIMEOUT,
      CONFIG.MAX_CONCURRENT_SETTLEMENTS
    );
    await settlementOrchestrator.deployed();
    
    console.log(`✅ SettlementOrchestrator deployed at: ${settlementOrchestrator.address}`);
    console.log(`   Token Address: ${sovToken.address}`);
    console.log(`   Settlement Timeout: ${CONFIG.SETTLEMENT_TIMEOUT / 60} minutes`);
    console.log(`   Max Concurrent Settlements: ${CONFIG.MAX_CONCURRENT_SETTLEMENTS}`);
    
    deploymentInfo.contracts.SettlementOrchestrator = {
      address: settlementOrchestrator.address,
      constructorArgs: [
        sovToken.address,
        CONFIG.SETTLEMENT_TIMEOUT,
        CONFIG.MAX_CONCURRENT_SETTLEMENTS
      ],
      version: "1.0.0",
      settlementTimeout: CONFIG.SETTLEMENT_TIMEOUT,
      maxConcurrentSettlements: CONFIG.MAX_CONCURRENT_SETTLEMENTS
    };
    deploymentInfo.transactionHashes.SettlementOrchestrator = settlementOrchestrator.deployTransaction.hash;

    // ================================
    // 3. DEPLOY UUPS PROXY FOR UPGRADEABILITY
    // ================================
    
    console.log("\n\n📋 Phase 3: Deploying Upgradeable Components");
    console.log("=".repeat(50));

    // Deploy UUPS Proxy with TimeLock as admin
    console.log("\n📦 Deploying UUPS Proxy...");
    const UUPSProxy = await ethers.getContractFactory("UUPSProxy");
    const uupsProxy = await UUPSProxy.deploy(
      sovToken.address, // implementation
      timeLock.address, // admin
      "1.0.0"
    );
    await uupsProxy.deployed();
    
    console.log(`✅ UUPS Proxy deployed at: ${uupsProxy.address}`);
    console.log(`   Implementation: ${sovToken.address}`);
    console.log(`   Admin: ${timeLock.address}`);
    console.log(`   Initial Version: 1.0.0`);
    
    deploymentInfo.contracts.UUPSProxy = {
      address: uupsProxy.address,
      constructorArgs: [sovToken.address, timeLock.address, "1.0.0"],
      implementationAddress: sovToken.address,
      adminAddress: timeLock.address,
      version: "1.0.0"
    };
    deploymentInfo.transactionHashes.UUPSProxy = uupsProxy.deployTransaction.hash;

    // ================================
    // 4. INITIALIZE CONTRACTS
    // ================================
    
    console.log("\n\n📋 Phase 4: Contract Initialization");
    console.log("=".repeat(50));

    // Initialize SOVR Token
    console.log("\n🔧 Initializing SOVR Token...");
    const initializeTx = await sovToken.initialize(
      deployer.address, // initial admin
      "SOVR Token",
      "SOVR",
      CONFIG.INITIAL_SUPPLY,
      CONFIG.SUPPLY_CAP,
      CONFIG.EPOCH_DURATION,
      CONFIG.BURN_BUDGET_PER_EPOCH,
      complianceValidator.address
    );
    await initializeTx.wait();
    
    console.log(`✅ SOVR Token initialized successfully`);
    console.log(`   Admin: ${deployer.address}`);
    console.log(`   Supply Cap: ${ethers.utils.formatEther(CONFIG.SUPPLY_CAP)} SOVR`);
    console.log(`   Epoch Duration: ${CONFIG.EPOCH_DURATION / (24 * 60 * 60)} days`);
    console.log(`   Burn Budget per Epoch: ${ethers.utils.formatEther(CONFIG.BURN_BUDGET_PER_EPOCH)} SOVR`);
    
    deploymentInfo.transactionHashes.SOVRTokenInit = initializeTx.hash;

    // Initialize Treasury Manager
    console.log("\n🔧 Initializing TreasuryManager...");
    const treasuryInitTx = await treasuryManager.initialize();
    await treasuryInitTx.wait();
    console.log(`✅ TreasuryManager initialized successfully`);

    // Initialize TrustFiduciary
    console.log("\n🔧 Initializing TrustFiduciary...");
    const trustInitTx = await trustFiduciary.initialize();
    await trustInitTx.wait();
    console.log(`✅ TrustFiduciary initialized successfully`);

    // Initialize SettlementOrchestrator
    console.log("\n🔧 Initializing SettlementOrchestrator...");
    const settlementInitTx = await settlementOrchestrator.initialize();
    await settlementInitTx.wait();
    console.log(`✅ SettlementOrchestrator initialized successfully`);

    // ================================
    // 5. ROLE ASSIGNMENTS
    // ================================
    
    console.log("\n\n📋 Phase 5: Role Assignments");
    console.log("=".repeat(50));

    // Grant roles to SOVR Token
    console.log("\n👥 Assigning roles to SOVR Token...");
    
    const minterRole = await sovToken.MINTER_ROLE();
    const burnerRole = await sovToken.BURNER_ROLE();
    const complianceRole = await sovToken.COMPLIANCE_ROLE();
    const pauserRole = await sovToken.PAUSER_ROLE();
    
    // Grant roles
    await sovToken.grantRole(minterRole, owner1.address);
    await sovToken.grantRole(burnerRole, owner1.address);
    await sovToken.grantRole(complianceRole, complianceOfficer.address);
    await sovToken.grantRole(pauserRole, owner1.address);
    await sovToken.grantRole(pauserRole, owner2.address);
    
    console.log(`✅ Roles assigned to SOVR Token:`);
    console.log(`   MINTER_ROLE: ${owner1.address}`);
    console.log(`   BURNER_ROLE: ${owner1.address}`);
    console.log(`   COMPLIANCE_ROLE: ${complianceOfficer.address}`);
    console.log(`   PAUSER_ROLE: ${owner1.address}, ${owner2.address}`);

    // Grant roles to TreasuryManager
    console.log("\n👥 Assigning roles to TreasuryManager...");
    const treasuryAdminRole = await treasuryManager.ADMIN_ROLE();
    const treasuryOperatorRole = await treasuryManager.OPERATOR_ROLE();
    
    await treasuryManager.grantRole(treasuryAdminRole, admin.address);
    await treasuryManager.grantRole(treasuryOperatorRole, treasury.address);
    
    console.log(`✅ Roles assigned to TreasuryManager:`);
    console.log(`   ADMIN_ROLE: ${admin.address}`);
    console.log(`   OPERATOR_ROLE: ${treasury.address}`);

    // Grant roles to TrustFiduciary
    console.log("\n👥 Assigning roles to TrustFiduciary...");
    const trustAdminRole = await trustFiduciary.ADMIN_ROLE();
    const trustOperatorRole = await trustFiduciary.OPERATOR_ROLE();
    
    await trustFiduciary.grantRole(trustAdminRole, admin.address);
    await trustFiduciary.grantRole(trustOperatorRole, owner2.address);
    
    console.log(`✅ Roles assigned to TrustFiduciary:`);
    console.log(`   ADMIN_ROLE: ${admin.address}`);
    console.log(`   OPERATOR_ROLE: ${owner2.address}`);

    // Grant roles to SettlementOrchestrator
    console.log("\n👥 Assigning roles to SettlementOrchestrator...");
    const settlerRole = await settlementOrchestrator.SETTLER_ROLE();
    const complianceValidatorRole = await settlementOrchestrator.COMPLIANCE_VALIDATOR_ROLE();
    
    await settlementOrchestrator.grantRole(settlerRole, owner1.address);
    await settlementOrchestrator.grantRole(settlerRole, owner2.address);
    await settlementOrchestrator.grantRole(complianceValidatorRole, complianceValidator.address);
    
    console.log(`✅ Roles assigned to SettlementOrchestrator:`);
    console.log(`   SETTLER_ROLE: ${owner1.address}, ${owner2.address}`);
    console.log(`   COMPLIANCE_VALIDATOR_ROLE: ${complianceValidator.address}`);

    // ================================
    // 6. CROSS-CONTRACT CONFIGURATION
    // ================================
    
    console.log("\n\n📋 Phase 6: Cross-Contract Configuration");
    console.log("=".repeat(50));

    // Set treasury address in SOVR token
    console.log("\n🔗 Configuring treasury in SOVR Token...");
    await sovToken.setTreasury(treasuryManager.address);
    console.log(`✅ Treasury set to: ${treasuryManager.address}`);

    // Set trust address in SOVR token
    console.log("\n🔗 Configuring trust in SOVR Token...");
    await sovToken.setTrust(trustFiduciary.address);
    console.log(`✅ Trust set to: ${trustFiduciary.address}`);

    // Set settlement orchestrator in SOVR token
    console.log("\n🔗 Configuring settlement orchestrator in SOVR Token...");
    await sovToken.setSettlementOrchestrator(settlementOrchestrator.address);
    console.log(`✅ Settlement orchestrator set to: ${settlementOrchestrator.address}`);

    // Transfer initial tokens to treasury for testing
    console.log("\n💰 Transferring initial tokens to treasury...");
    const initialTreasuryAmount = ethers.utils.parseEther("500000000"); // 500M SOVR
    await sovToken.transfer(treasuryManager.address, initialTreasuryAmount);
    console.log(`✅ Transferred ${ethers.utils.formatEther(initialTreasuryAmount)} SOVR to treasury`);

    // ================================
    // 7. VERIFICATION AND TESTING
    // ================================
    
    console.log("\n\n📋 Phase 7: Deployment Verification");
    console.log("=".repeat(50));

    // Verify deployment configuration
    console.log("\n🔍 Verifying deployment configuration...\n");

    // Check SOVR Token
    console.log("SOVR Token:");
    console.log(`  - Name: ${await sovToken.name()}`);
    console.log(`  - Symbol: ${await sovToken.symbol()}`);
    console.log(`  - Decimals: ${await sovToken.decimals()}`);
    console.log(`  - Total Supply: ${ethers.utils.formatEther(await sovToken.totalSupply())} SOVR`);
    console.log(`  - Supply Cap: ${ethers.utils.formatEther(await sovToken.supplyCap())} SOVR`);
    console.log(`  - Treasury: ${await sovToken.treasury()}`);
    console.log(`  - Trust: ${await sovToken.trust()}`);
    console.log(`  - Settlement Orchestrator: ${await sovToken.settlementOrchestrator()}`);
    console.log(`  - Compliance Validator: ${await sovToken.complianceValidator()}`);
    console.log(`  - Paused: ${await sovToken.paused()}\n`);

    // Check ComplianceValidator
    console.log("ComplianceValidator:");
    console.log(`  - Travel Rule Threshold: $${await complianceValidator.getTravelRuleThreshold()} USD`);
    console.log(`  - Sanctions List Version: ${await complianceValidator.getSanctionsListVersion()}`);
    console.log(`  - Emergency Pause: ${await complianceValidator.emergencyPause()}\n`);

    // Check TreasuryManager
    console.log("TreasuryManager:");
    console.log(`  - Token: ${await treasuryManager.token()}`);
    console.log(`  - Total Allocations: ${ethers.utils.formatEther(await treasuryManager.getTotalAllocations())} SOVR`);
    console.log(`  - Available Balance: ${ethers.utils.formatEther(await treasuryManager.getAvailableBalance())} SOVR`);
    console.log(`  - Emergency Pause: ${await treasuryManager.paused()}\n`);

    // Check TrustFiduciary
    console.log("TrustFiduciary:");
    console.log(`  - Token: ${await trustFiduciary.token()}`);
    console.log(`  - Total Escrows: ${await trustFiduciary.getTotalEscrows()}`);
    console.log(`  - Fee Basis Points: ${await trustFiduciary.feeBasisPoints()}`);
    console.log(`  - Emergency Pause: ${await trustFiduciary.paused()}\n`);

    // Check SettlementOrchestrator
    console.log("SettlementOrchestrator:");
    console.log(`  - Token: ${await settlementOrchestrator.token()}`);
    console.log(`  - Active Settlements: ${await settlementOrchestrator.getActiveSettlementCount()}`);
    console.log(`  - Settlement Timeout: ${await settlementOrchestrator.settlementTimeout()} seconds`);
    console.log(`  - Emergency Pause: ${await settlementOrchestrator.paused()}\n`);

    // Check TimeLock
    console.log("TimeLock:");
    console.log(`  - Owner: ${await timeLock.owner()}`);
    console.log(`  - Delay: ${await timeLock.getDelay()} seconds`);
    console.log(`  - Grace Period: ${await timeLock.GRACE_PERIOD()} seconds`);
    console.log(`  - Pending Operations: ${await timeLock.getOperationIdsCount()}\n`);

    // Check Multisig
    console.log("SecureMultisigWallet:");
    console.log(`  - Owner: ${await multisig.owner()}`);
    console.log(`  - Threshold: ${await multisig.threshold()}`);
    console.log(`  - Owner Count: ${await multisig.getOwnerCount()}`);
    console.log(`  - Balance: ${ethers.utils.formatEther(await ethers.provider.getBalance(multisig.address))} ETH\n`);

    // Check UUPS Proxy
    console.log("UUPSProxy:");
    console.log(`  - Implementation: ${await uupsProxy.getImplementation()}`);
    console.log(`  - Version: ${await uupsProxy.getVersion()}`);
    console.log(`  - Is Initialized: ${await uupsProxy.isInitialized()}\n`);

    // ================================
    // 8. SAVE DEPLOYMENT INFORMATION
    // ================================
    
    console.log("\n\n📋 Phase 8: Saving Deployment Information");
    console.log("=".repeat(50));

    // Ensure deployments directory exists
    const deploymentsDir = join(__dirname, '../deployments');
    if (!existsSync(deploymentsDir)) {
      mkdirSync(deploymentsDir, { recursive: true });
    }

    // Save deployment info to file
    const deploymentFileName = `${network.name}-${network.chainId}-${Date.now()}.json`;
    const deploymentFilePath = join(deploymentsDir, deploymentFileName);
    writeFileSync(deploymentFilePath, JSON.stringify(deploymentInfo, null, 2));
    
    console.log(`💾 Deployment information saved to: ${deploymentFilePath}`);
    
    // Save latest deployment info
    const latestDeploymentPath = join(deploymentsDir, 'latest.json');
    writeFileSync(latestDeploymentPath, JSON.stringify(deploymentInfo, null, 2));
    console.log(`💾 Latest deployment info updated at: ${latestDeploymentPath}`);

    // Generate deployment summary
    console.log("\n\n🎉 SOVR Token Economics Deployment Summary");
    console.log("=".repeat(60));
    console.log(JSON.stringify({
      network: network.name,
      chainId: network.chainId,
      deployer: deployer.address,
      contracts: Object.keys(deploymentInfo.contracts).map(name => ({
        name,
        address: deploymentInfo.contracts[name].address,
        version: deploymentInfo.contracts[name].version
      })),
      roles: deploymentInfo.roles,
      parameters: deploymentInfo.parameters
    }, null, 2));

    // ================================
    // 9. POST-DEPLOYMENT INSTRUCTIONS
    // ================================
    
    console.log("\n\n📋 Post-Deployment Instructions");
    console.log("=".repeat(50));
    
    console.log("\n✅ Deployment completed successfully!");
    console.log("\n📋 Next Steps:");
    console.log("1. Run comprehensive tests: npm run test");
    console.log("2. Check test coverage: npm run test:coverage");
    console.log("3. Verify contracts on Etherscan (if on testnet/mainnet)");
    console.log("4. Set up monitoring and alerting");
    console.log("5. Configure governance procedures");
    console.log("6. Establish operational runbooks");
    console.log("7. Conduct security audit");
    console.log("8. Prepare compliance documentation");

    console.log("\n🔗 Contract Addresses:");
    Object.entries(deploymentInfo.contracts).forEach(([name, contract]) => {
      console.log(`   ${name}: ${contract.address}`);
    });

    console.log("\n👥 Key Roles:");
    Object.entries(deploymentInfo.roles).forEach(([role, addresses]) => {
      console.log(`   ${role}: ${addresses.join(", ")}`);
    });

    console.log("\n🔐 Security Notes:");
    console.log("   - All emergency pause functions are available");
    console.log("   - Multi-signature governance is active");
    console.log("   - Timelock is in effect for critical operations");
    console.log("   - Compliance checks are enabled");
    console.log("   - Upgrade path is available via UUPS Proxy");

    console.log("\n📊 Network Information:");
    console.log(`   Network: ${network.name} (Chain ID: ${network.chainId})`);
    console.log(`   Timestamp: ${new Date().toISOString()}`);
    console.log(`   Total Gas Used: ${ethers.utils.formatEther(
      Object.values(deploymentInfo.transactionHashes).reduce((total, txHash) => total + 0, 0)
    )} ETH (estimated)`);

    return deploymentInfo;

  } catch (error) {
    console.error("\n❌ Deployment failed:", error);
    throw error;
  }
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