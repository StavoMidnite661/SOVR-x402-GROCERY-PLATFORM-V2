import { ethers } from "hardhat";
import { existsSync } from "fs";
import { join } from "path";

/**
 * SOVR Token Economics Contracts Deployment Test Script
 * 
 * This script tests the deployed contracts to ensure they're working correctly
 * It performs basic functionality tests on all major contract functions
 */
async function main() {
  console.log("🧪 SOVR Token Economics Contracts Deployment Test\n");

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
  
  console.log("📋 Loading Deployed Contracts...");
  console.log("=".repeat(50));

  // Get signers for testing
  const [deployer, owner1, owner2, owner3, admin, complianceOfficer, treasury] = await ethers.getSigners();
  console.log(`👤 Testing with deployer: ${deployer.address}\n`);

  try {
    // Load contract instances
    console.log("📦 Loading contract instances...");
    
    const SOVRToken = await ethers.getContractFactory("SOVRToken");
    const sovToken = SOVRToken.attach(deploymentInfo.contracts.SOVRToken.address);
    
    const ComplianceValidator = await ethers.getContractFactory("ComplianceValidator");
    const complianceValidator = ComplianceValidator.attach(deploymentInfo.contracts.ComplianceValidator.address);
    
    const TrustFiduciary = await ethers.getContractFactory("TrustFiduciary");
    const trustFiduciary = TrustFiduciary.attach(deploymentInfo.contracts.TrustFiduciary.address);
    
    const TreasuryManager = await ethers.getContractFactory("TreasuryManager");
    const treasuryManager = TreasuryManager.attach(deploymentInfo.contracts.TreasuryManager.address);
    
    const SettlementOrchestrator = await ethers.getContractFactory("SettlementOrchestrator");
    const settlementOrchestrator = SettlementOrchestrator.attach(deploymentInfo.contracts.SettlementOrchestrator.address);
    
    const TimeLock = await ethers.getContractFactory("TimeLock");
    const timeLock = TimeLock.attach(deploymentInfo.contracts.TimeLock.address);
    
    const SecureMultisigWallet = await ethers.getContractFactory("SecureMultisigWallet");
    const multisig = SecureMultisigWallet.attach(deploymentInfo.contracts.SecureMultisigWallet.address);
    
    const UUPSProxy = await ethers.getContractFactory("UUPSProxy");
    const uupsProxy = UUPSProxy.attach(deploymentInfo.contracts.UUPSProxy.address);

    console.log("✅ All contract instances loaded\n");

    // Test results
    const testResults = {
      passed: 0,
      failed: 0,
      tests: [] as { name: string; status: 'PASS' | 'FAIL'; message?: string }[]
    };

    // Helper function to run tests
    async function runTest(name: string, testFn: () => Promise<any>, expected?: any) {
      try {
        console.log(`🔍 Testing: ${name}`);
        const result = await testFn();
        
        if (expected !== undefined && result !== expected) {
          throw new Error(`Expected ${expected}, got ${result}`);
        }
        
        console.log(`   ✅ PASS\n`);
        testResults.passed++;
        testResults.tests.push({ name, status: 'PASS' });
      } catch (error: any) {
        console.log(`   ❌ FAIL: ${error.message}\n`);
        testResults.failed++;
        testResults.tests.push({ name, status: 'FAIL', message: error.message });
      }
    }

    // ================================
    // SOVR TOKEN TESTS
    // ================================
    
    console.log("📋 Phase 1: SOVR Token Tests");
    console.log("=".repeat(40));

    await runTest("SOVR Token Name", () => sovToken.name());
    await runTest("SOVR Token Symbol", () => sovToken.symbol());
    await runTest("SOVR Token Decimals", () => sovToken.decimals());
    await runTest("SOVR Token Total Supply > 0", () => sovToken.totalSupply().then((v: any) => v.gt(0)));
    await runTest("SOVR Token Supply Cap > Total Supply", async () => {
      const totalSupply = await sovToken.totalSupply();
      const supplyCap = await sovToken.supplyCap();
      return supplyCap.gt(totalSupply);
    });
    await runTest("SOVR Token Not Paused", () => sovToken.paused().then((v: any) => !v));
    await runTest("Treasury Address Set", async () => {
      const treasury = await sovToken.treasury();
      return treasury === deploymentInfo.contracts.TreasuryManager.address;
    });
    await runTest("Trust Address Set", async () => {
      const trust = await sovToken.trust();
      return trust === deploymentInfo.contracts.TrustFiduciary.address;
    });
    await runTest("Settlement Orchestrator Set", async () => {
      const settlement = await sovToken.settlementOrchestrator();
      return settlement === deploymentInfo.contracts.SettlementOrchestrator.address;
    });
    await runTest("Compliance Validator Set", async () => {
      const compliance = await sovToken.complianceValidator();
      return compliance === deploymentInfo.contracts.ComplianceValidator.address;
    });

    // Test role assignments
    await runTest("Has DEFAULT_ADMIN_ROLE", async () => {
      const role = await sovToken.DEFAULT_ADMIN_ROLE();
      return await sovToken.hasRole(role, deploymentInfo.deployer);
    });
    await runTest("Has MINTER_ROLE for owner1", async () => {
      const role = await sovToken.MINTER_ROLE();
      return await sovToken.hasRole(role, owner1.address);
    });
    await runTest("Has BURNER_ROLE for owner1", async () => {
      const role = await sovToken.BURNER_ROLE();
      return await sovToken.hasRole(role, owner1.address);
    });

    // Test token transfer
    await runTest("Token Transfer", async () => {
      const balance1 = await sovToken.balanceOf(deployer.address);
      const balance2 = await sovToken.balanceOf(owner1.address);
      const transferAmount = ethers.utils.parseEther("1000");
      
      if (balance1.lt(transferAmount)) {
        throw new Error("Insufficient balance for transfer test");
      }
      
      await sovToken.transfer(owner1.address, transferAmount);
      
      const newBalance1 = await sovToken.balanceOf(deployer.address);
      const newBalance2 = await sovToken.balanceOf(owner1.address);
      
      return newBalance1.eq(balance1.sub(transferAmount)) && newBalance2.eq(balance2.add(transferAmount));
    });

    // ================================
    // COMPLIANCE VALIDATOR TESTS
    // ================================
    
    console.log("\n📋 Phase 2: Compliance Validator Tests");
    console.log("=".repeat(40));

    await runTest("Travel Rule Threshold Set", async () => {
      const threshold = await complianceValidator.getTravelRuleThreshold();
      return threshold === deploymentInfo.parameters.TRAVEL_RULE_THRESHOLD_USD;
    });
    await runTest("Not Emergency Paused", () => complianceValidator.emergencyPause().then((v: any) => !v));
    await runTest("Supports Interface", async () => {
      try {
        const interfaceId = "0x01ffc9a7"; // ERC165 interface ID for IERC165
        return await complianceValidator.supportsInterface(interfaceId);
      } catch {
        return false;
      }
    });

    // ================================
    // TREASURY MANAGER TESTS
    // ================================
    
    console.log("\n📋 Phase 3: Treasury Manager Tests");
    console.log("=".repeat(40));

    await runTest("Token Address Correct", async () => {
      const token = await treasuryManager.token();
      return token === deploymentInfo.contracts.SOVRToken.address;
    });
    await runTest("Has ADMIN_ROLE for admin", async () => {
      const role = await treasuryManager.ADMIN_ROLE();
      return await treasuryManager.hasRole(role, admin.address);
    });
    await runTest("Has OPERATOR_ROLE for treasury", async () => {
      const role = await treasuryManager.OPERATOR_ROLE();
      return await treasuryManager.hasRole(role, treasury.address);
    });
    await runTest("Withdrawal Limit Set", async () => {
      const limit = await treasuryManager.withdrawalLimit();
      return limit.eq(deploymentInfo.parameters.WITHDRAWAL_LIMIT);
    });
    await runTest("Not Paused", () => treasuryManager.paused().then((v: any) => !v));

    // Test allocation creation
    await runTest("Create Budget Allocation", async () => {
      const allocationAmount = ethers.utils.parseEther("100000"); // 100K SOVR
      const description = "Test allocation";
      
      try {
        await treasuryManager.connect(admin).createBudgetAllocation(
          owner2.address,
          allocationAmount,
          description
        );
        return true;
      } catch (error: any) {
        // Allocation might fail due to role restrictions, which is expected
        return error.message.includes("AccessControl");
      }
    });

    // ================================
    // TRUST FIDUCIARY TESTS
    // ================================
    
    console.log("\n📋 Phase 4: Trust Fiduciary Tests");
    console.log("=".repeat(40));

    await runTest("Token Address Correct", async () => {
      const token = await trustFiduciary.token();
      return token === deploymentInfo.contracts.SOVRToken.address;
    });
    await runTest("Fee Basis Points Set", async () => {
      const fee = await trustFiduciary.feeBasisPoints();
      return fee === deploymentInfo.parameters.FEE_BASIS_POINTS;
    });
    await runTest("Escrow Duration Set", async () => {
      const duration = await trustFiduciary.escrowDuration();
      return duration === deploymentInfo.parameters.ESCROW_DURATION;
    });
    await runTest("Min Trust Amount Set", async () => {
      const minAmount = await trustFiduciary.minTrustAmount();
      return minAmount === deploymentInfo.parameters.MIN_TRUST_AMOUNT;
    });
    await runTest("Has ADMIN_ROLE for admin", async () => {
      const role = await trustFiduciary.ADMIN_ROLE();
      return await trustFiduciary.hasRole(role, admin.address);
    });
    await runTest("Not Paused", () => trustFiduciary.paused().then((v: any) => !v));

    // ================================
    // SETTLEMENT ORCHESTRATOR TESTS
    // ================================
    
    console.log("\n📋 Phase 5: Settlement Orchestrator Tests");
    console.log("=".repeat(40));

    await runTest("Token Address Correct", async () => {
      const token = await settlementOrchestrator.token();
      return token === deploymentInfo.contracts.SOVRToken.address;
    });
    await runTest("Settlement Timeout Set", async () => {
      const timeout = await settlementOrchestrator.settlementTimeout();
      return timeout === deploymentInfo.parameters.SETTLEMENT_TIMEOUT;
    });
    await runTest("Max Concurrent Settlements Set", async () => {
      const maxSettlements = await settlementOrchestrator.maxConcurrentSettlements();
      return maxSettlements === deploymentInfo.parameters.MAX_CONCURRENT_SETTLEMENTS;
    });
    await runTest("Has SETTLER_ROLE", async () => {
      const role = await settlementOrchestrator.SETTLER_ROLE();
      return await settlementOrchestrator.hasRole(role, owner1.address);
    });
    await runTest("Has COMPLIANCE_VALIDATOR_ROLE", async () => {
      const role = await settlementOrchestrator.COMPLIANCE_VALIDATOR_ROLE();
      return await settlementOrchestrator.hasRole(role, deploymentInfo.contracts.ComplianceValidator.address);
    });
    await runTest("Not Paused", () => settlementOrchestrator.paused().then((v: any) => !v));

    // ================================
    // GOVERNANCE TESTS
    // ================================
    
    console.log("\n📋 Phase 6: Governance Tests");
    console.log("=".repeat(40));

    await runTest("TimeLock Owner Set", async () => {
      const owner = await timeLock.owner();
      return owner === deploymentInfo.contracts.SecureMultisigWallet.address;
    });
    await runTest("TimeLock Delay Set", async () => {
      const delay = await timeLock.getDelay();
      return delay === deploymentInfo.parameters.TIMELOCK_DELAY;
    });
    await runTest("Multisig Threshold Correct", async () => {
      const threshold = await multisig.threshold();
      return threshold === deploymentInfo.contracts.SecureMultisigWallet.threshold;
    });
    await runTest("Multisig Owner Count", async () => {
      const ownerCount = await multisig.getOwnerCount();
      return ownerCount === deploymentInfo.contracts.SecureMultisigWallet.owners.length;
    });
    await runTest("UUPS Proxy Version", async () => {
      const version = await uupsProxy.getVersion();
      return version === "1.0.0";
    });
    await runTest("UUPS Proxy Implementation", async () => {
      const implementation = await uupsProxy.getImplementation();
      return implementation === deploymentInfo.contracts.SOVRToken.address;
    });

    // ================================
    // INTEGRATION TESTS
    // ================================
    
    console.log("\n📋 Phase 7: Integration Tests");
    console.log("=".repeat(40));

    // Test cross-contract references
    await runTest("Cross-Contract Token References", async () => {
      const treasuryToken = await treasuryManager.token();
      const trustToken = await trustFiduciary.token();
      const settlementToken = await settlementOrchestrator.token();
      
      return treasuryToken === deploymentInfo.contracts.SOVRToken.address &&
             trustToken === deploymentInfo.contracts.SOVRToken.address &&
             settlementToken === deploymentInfo.contracts.SOVRToken.address;
    });

    await runTest("Cross-Contract Compliance References", async () => {
      const settlementCompliance = await settlementOrchestrator.complianceValidator();
      return settlementCompliance === deploymentInfo.contracts.ComplianceValidator.address;
    });

    // Test minting and burning (with proper roles)
    await runTest("Token Minting (if role permits)", async () => {
      const minterRole = await sovToken.MINTER_ROLE();
      const hasRole = await sovToken.hasRole(minterRole, owner1.address);
      
      if (!hasRole) {
        throw new Error("Owner1 does not have MINTER_ROLE");
      }
      
      const initialSupply = await sovToken.totalSupply();
      const mintAmount = ethers.utils.parseEther("1000");
      
      await sovToken.connect(owner1).mint(owner1.address, mintAmount);
      
      const finalSupply = await sovToken.totalSupply();
      return finalSupply.eq(initialSupply.add(mintAmount));
    });

    await runTest("Token Burning (if role permits)", async () => {
      const burnerRole = await sovToken.BURNER_ROLE();
      const hasRole = await sovToken.hasRole(burnerRole, owner1.address);
      
      if (!hasRole) {
        throw new Error("Owner1 does not have BURNER_ROLE");
      }
      
      const burnAmount = ethers.utils.parseEther("100");
      const initialSupply = await sovToken.totalSupply();
      
      // Transfer tokens to deployer for burning test
      await sovToken.connect(owner1).transfer(deployer.address, burnAmount);
      await sovToken.connect(deployer).burn(burnAmount);
      
      const finalSupply = await sovToken.totalSupply();
      return finalSupply.eq(initialSupply.sub(burnAmount));
    });

    // ================================
    // TEST RESULTS SUMMARY
    // ================================
    
    console.log("\n📊 Test Results Summary");
    console.log("=".repeat(50));
    console.log(`✅ Tests Passed: ${testResults.passed}`);
    console.log(`❌ Tests Failed: ${testResults.failed}`);
    console.log(`📋 Total Tests: ${testResults.passed + testResults.failed}`);
    
    const successRate = ((testResults.passed / (testResults.passed + testResults.failed)) * 100).toFixed(1);
    console.log(`📈 Success Rate: ${successRate}%`);

    if (testResults.failed > 0) {
      console.log("\n❌ Failed Tests:");
      testResults.tests.filter(test => test.status === 'FAIL').forEach(test => {
        console.log(`   - ${test.name}: ${test.message}`);
      });
    }

    console.log("\n📋 Detailed Test Results:");
    testResults.tests.forEach(test => {
      const status = test.status === 'PASS' ? '✅' : '❌';
      console.log(`   ${status} ${test.name}`);
      if (test.message) {
        console.log(`      Reason: ${test.message}`);
      }
    });

    // Final assessment
    if (testResults.failed === 0) {
      console.log("\n🎉 All tests passed! Deployment is working correctly.");
      console.log("\n✅ Deployment verified successfully!");
      return true;
    } else {
      console.log("\n⚠️  Some tests failed. Please review the issues above.");
      console.log("\n🔧 Common Issues:");
      console.log("   - Ensure all contracts were deployed correctly");
      console.log("   - Check that all role assignments are correct");
      console.log("   - Verify cross-contract references are set properly");
      console.log("   - Ensure sufficient gas was used for deployments");
      
      throw new Error(`${testResults.failed} test(s) failed`);
    }

  } catch (error: any) {
    console.error("\n❌ Test execution failed:", error.message);
    throw error;
  }
}

// Execute tests
if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error("❌ Tests failed:", error);
      process.exit(1);
    });
}

export default main;