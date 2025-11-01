const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");

describe("Gas Optimization Tests", function () {
  let secureToken;
  let baseSecurityContract;
  let owner;
  let admin;
  let compliance;
  let user1;
  let user2;
  let user3;

  const ROLES = {
    ADMIN_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ADMIN_ROLE")),
    COMPLIANCE_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("COMPLIANCE_ROLE")),
    ORACLE_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ORACLE_ROLE")),
    RELAYER_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("RELAYER_ROLE")),
  };

  beforeEach(async function () {
    [owner, admin, compliance, user1, user2, user3] = await ethers.getSigners();

    const SecureToken = await ethers.getContractFactory("SecureToken");
    secureToken = await upgrades.deployProxy(
      SecureToken,
      [owner.address, owner.address, ethers.utils.parseEther("1000000")],
      { initializer: "initialize" }
    );
    await secureToken.deployed();

    const MockSecureContract = await ethers.getContractFactory("MockSecureContract");
    baseSecurityContract = await upgrades.deployProxy(
      MockSecureContract,
      [owner.address],
      { initializer: "initialize" }
    );
    await baseSecurityContract.deployed();

    await secureToken.grantRole(ROLES.ADMIN_ROLE, admin.address);
    await secureToken.grantRole(ROLES.COMPLIANCE_ROLE, compliance.address);
  });

  describe("Token Transfer Gas Optimization", function () {
    it("Should optimize regular transfers", async function () {
      const transferAmount = ethers.utils.parseEther("1000");
      
      const tx = await secureToken.transfer(user1.address, transferAmount);
      const receipt = await tx.wait();
      
      console.log(`Regular transfer gas usage: ${receipt.gasUsed} gas`);
      
      // Regular transfers should be under 100k gas
      expect(receipt.gasUsed).to.be.lessThan(100000);
      
      // Should be more than minimum (21k base + operations)
      expect(receipt.gasUsed).to.be.greaterThan(50000);
    });

    it("Should optimize transferFrom operations", async function () {
      await secureToken.transfer(user1.address, ethers.utils.parseEther("10000"));
      
      const transferAmount = ethers.utils.parseEther("1000");
      const tx = await secureToken.connect(user1).transferFrom(owner.address, user2.address, transferAmount);
      const receipt = await tx.wait();
      
      console.log(`TransferFrom gas usage: ${receipt.gasUsed} gas`);
      
      // TransferFrom should be slightly more expensive than regular transfer
      expect(receipt.gasUsed).to.be.lessThan(120000);
      expect(receipt.gasUsed).to.be.greaterThan(60000);
    });

    it("Should minimize gas for small transfers", async function () {
      const smallAmount = ethers.utils.parseEther("1");
      
      const tx = await secureToken.transfer(user1.address, smallAmount);
      const receipt = await tx.wait();
      
      console.log(`Small transfer gas usage: ${receipt.gasUsed} gas`);
      
      // Small transfers should still be relatively efficient
      expect(receipt.gasUsed).to.be.lessThan(80000);
    });

    it("Should optimize batch operations", async function () {
      // Perform multiple transfers in sequence
      const transfers = [
        { to: user1.address, amount: ethers.utils.parseEther("1000") },
        { to: user2.address, amount: ethers.utils.parseEther("2000") },
        { to: user3.address, amount: ethers.utils.parseEther("3000") },
      ];

      let totalGas = 0;
      for (const transfer of transfers) {
        const tx = await secureToken.transfer(transfer.to, transfer.amount);
        const receipt = await tx.wait();
        totalGas = totalGas.add(receipt.gasUsed);
      }

      console.log(`Batch transfers total gas: ${totalGas} gas`);
      console.log(`Average gas per transfer: ${totalGas.div(transfers.length)} gas`);
      
      // Each transfer should still be efficient
      expect(totalGas).to.be.lessThan(300000);
    });
  });

  describe("Minting Gas Optimization", function () {
    it("Should optimize minting operations", async function () {
      const mintAmount = ethers.utils.parseEther("1000");
      
      const tx = await secureToken.connect(compliance).mint(user1.address, mintAmount);
      const receipt = await tx.wait();
      
      console.log(`Minting gas usage: ${receipt.gasUsed} gas`);
      
      // Minting should be relatively efficient
      expect(receipt.gasUsed).to.be.lessThan(80000);
      expect(receipt.gasUsed).to.be.greaterThan(30000);
    });

    it("Should optimize admin minting", async function () {
      const mintAmount = ethers.utils.parseEther("500");
      
      const tx = await secureToken.mint(user1.address, mintAmount);
      const receipt = await tx.wait();
      
      console.log(`Admin minting gas usage: ${receipt.gasUsed} gas`);
      
      // Admin minting should be slightly cheaper due to role check optimization
      expect(receipt.gasUsed).to.be.lessThan(70000);
    });

    it("Should optimize large minting operations", async function () {
      const largeMint = ethers.utils.parseEther("100000");
      
      const tx = await secureToken.connect(compliance).mint(user1.address, largeMint);
      const receipt = await tx.wait();
      
      console.log(`Large minting gas usage: ${receipt.gasUsed} gas`);
      
      // Large mints should not be significantly more expensive
      expect(receipt.gasUsed).to.be.lessThan(90000);
    });
  });

  describe("Burning Gas Optimization", function () {
    it("Should optimize burning operations", async function () {
      await secureToken.transfer(user1.address, ethers.utils.parseEther("10000"));
      const burnAmount = ethers.utils.parseEther("1000");
      
      const tx = await secureToken.connect(user1).burn(burnAmount);
      const receipt = await tx.wait();
      
      console.log(`Burning gas usage: ${receipt.gasUsed} gas`);
      
      // Burning should be efficient
      expect(receipt.gasUsed).to.be.lessThan(70000);
    });

    it("Should optimize emergency burning", async function () {
      await secureToken.freezeAccount(user1.address, true);
      await secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("500"));
      
      const burnAmount = ethers.utils.parseEther("200");
      const tx = await secureToken.emergencyBurn(user1.address, burnAmount);
      const receipt = await tx.wait();
      
      console.log(`Emergency burning gas usage: ${receipt.gasUsed} gas`);
      
      // Emergency burning should be reasonably efficient
      expect(receipt.gasUsed).to.be.lessThan(90000);
    });
  });

  describe("Role Management Gas Optimization", function () {
    it("Should optimize role granting", async function () {
      const tx = await baseSecurityContract.grantRole(ROLES.COMPLIANCE_ROLE, user1.address);
      const receipt = await tx.wait();
      
      console.log(`Role granting gas usage: ${receipt.gasUsed} gas`);
      
      // Role operations should be efficient
      expect(receipt.gasUsed).to.be.lessThan(60000);
    });

    it("Should optimize role revocation", async function () {
      await baseSecurityContract.grantRole(ROLES.COMPLIANCE_ROLE, user1.address);
      
      const tx = await baseSecurityContract.revokeRole(ROLES.COMPLIANCE_ROLE, user1.address);
      const receipt = await tx.wait();
      
      console.log(`Role revocation gas usage: ${receipt.gasUsed} gas`);
      
      // Revocation should be efficient
      expect(receipt.gasUsed).to.be.lessThan(60000);
    });

    it("Should optimize batch role operations", async function () {
      const roles = [ROLES.COMPLIANCE_ROLE, ROLES.ORACLE_ROLE, ROLES.RELAYER_ROLE];
      
      let totalGas = 0;
      for (const role of roles) {
        const tx = await baseSecurityContract.grantRole(role, user1.address);
        const receipt = await tx.wait();
        totalGas = totalGas.add(receipt.gasUsed);
      }
      
      console.log(`Batch role grants total gas: ${totalGas} gas`);
      console.log(`Average gas per role grant: ${totalGas.div(roles.length)} gas`);
      
      // Each role grant should be efficient
      expect(totalGas).to.be.lessThan(200000);
    });
  });

  describe("Compliance Operations Gas Optimization", function () {
    it("Should optimize whitelist operations", async function () {
      const tx = await secureToken.whitelistAddress(user1.address, true);
      const receipt = await tx.wait();
      
      console.log(`Whitelist operation gas usage: ${receipt.gasUsed} gas`);
      
      // Whitelist operations should be efficient
      expect(receipt.gasUsed).to.be.lessThan(50000);
    });

    it("Should optimize blacklist operations", async function () {
      const tx = await secureToken.blacklistAddress(user1.address, true);
      const receipt = await tx.wait();
      
      console.log(`Blacklist operation gas usage: ${receipt.gasUsed} gas`);
      
      // Blacklist operations should be efficient
      expect(receipt.gasUsed).to.be.lessThan(50000);
    });

    it("Should optimize freeze operations", async function () {
      const tx = await secureToken.freezeAccount(user1.address, true);
      const receipt = await tx.wait();
      
      console.log(`Freeze operation gas usage: ${receipt.gasUsed} gas`);
      
      // Freeze operations should be efficient
      expect(receipt.gasUsed).to.be.lessThan(50000);
    });

    it("Should optimize batch compliance operations", async function () {
      const addresses = [user1.address, user2.address, user3.address];
      
      let totalGas = 0;
      for (const address of addresses) {
        const tx = await secureToken.whitelistAddress(address, true);
        const receipt = await tx.wait();
        totalGas = totalGas.add(receipt.gasUsed);
      }
      
      console.log(`Batch whitelist total gas: ${totalGas} gas`);
      console.log(`Average gas per whitelist: ${totalGas.div(addresses.length)} gas`);
      
      // Each whitelist operation should be efficient
      expect(totalGas).to.be.lessThan(150000);
    });
  });

  describe("Emergency Operations Gas Optimization", function () {
    it("Should optimize emergency pause", async function () {
      const tx = await secureToken.emergencyPause("Security incident");
      const receipt = await tx.wait();
      
      console.log(`Emergency pause gas usage: ${receipt.gasUsed} gas`);
      
      // Emergency operations should be very efficient
      expect(receipt.gasUsed).to.be.lessThan(30000);
    });

    it("Should optimize emergency unpause", async function () {
      await secureToken.emergencyPause("Security incident");
      
      const tx = await secureToken.emergencyUnpause("Issue resolved");
      const receipt = await tx.wait();
      
      console.log(`Emergency unpause gas usage: ${receipt.gasUsed} gas`);
      
      // Emergency unpause should be efficient
      expect(receipt.gasUsed).to.be.lessThan(30000);
    });
  });

  describe("Configuration Updates Gas Optimization", function () {
    it("Should optimize transaction limit updates", async function () {
      const newLimit = ethers.utils.parseEther("500000");
      const tx = await secureToken.setMaxTransactionAmount(newLimit);
      const receipt = await tx.wait();
      
      console.log(`Transaction limit update gas usage: ${receipt.gasUsed} gas`);
      
      // Configuration updates should be efficient
      expect(receipt.gasUsed).to.be.lessThan(40000);
    });

    it("Should optimize daily transfer limit updates", async function () {
      const newLimit = ethers.utils.parseEther("20000000");
      const tx = await secureToken.setMaxDailyTransfer(newLimit);
      const receipt = await tx.wait();
      
      console.log(`Daily transfer limit update gas usage: ${receipt.gasUsed} gas`);
      
      // Configuration updates should be efficient
      expect(receipt.gasUsed).to.be.lessThan(40000);
    });
  });

  describe("Storage Optimization", function () {
    it("Should optimize storage writes", async function () {
      // Perform multiple operations that modify storage
      const operations = [
        () => secureToken.transfer(user1.address, ethers.utils.parseEther("1000")),
        () => secureToken.whitelistAddress(user1.address, true),
        () => secureToken.blacklistAddress(user2.address, true),
        () => secureToken.freezeAccount(user3.address, true),
      ];

      let totalGas = 0;
      for (const operation of operations) {
        const tx = await operation();
        const receipt = await tx.wait();
        totalGas = totalGas.add(receipt.gasUsed);
      }
      
      console.log(`Storage operations total gas: ${totalGas} gas`);
      
      // Storage operations should be reasonably efficient
      expect(totalGas).to.be.lessThan(200000);
    });

    it("Should optimize event emissions", async function () {
      const tx = await secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("1000"));
      const receipt = await tx.wait();
      
      // Check that event is emitted efficiently
      expect(receipt.logs).to.have.lengthOf(1);
      
      console.log(`Event emission gas usage: ${receipt.gasUsed} gas`);
      console.log(`Event logs count: ${receipt.logs.length}`);
    });
  });

  describe("External Call Optimization", function () {
    it("Should optimize external function calls", async function () {
      const tx = await baseSecurityContract.performSecurityCheck("role_check");
      const receipt = await tx.wait();
      
      console.log(`External call gas usage: ${receipt.gasUsed} gas`);
      
      // External calls should be reasonable
      expect(receipt.gasUsed).to.be.lessThan(60000);
    });

    it("Should optimize authorized contract calls", async function () {
      const MockContract = await ethers.getContractFactory("MockSecureContract");
      const mockContract = await MockContract.deploy();
      await mockContract.deployed();
      
      await baseSecurityContract.authorizeContract(mockContract.address, true);
      
      const tx = await mockContract.authorizedOnlyFunction();
      const receipt = await tx.wait();
      
      console.log(`Authorized contract call gas usage: ${receipt.gasUsed} gas`);
      
      // Cross-contract calls should be reasonable
      expect(receipt.gasUsed).to.be.lessThan(100000);
    });
  });

  describe("Gas Usage Comparisons", function () {
    it("Should compare gas usage across different operations", async function () {
      const operations = [
        { name: "Transfer", gas: 0 },
        { name: "Mint", gas: 0 },
        { name: "Burn", gas: 0 },
        { name: "Role Grant", gas: 0 },
        { name: "Compliance Check", gas: 0 },
        { name: "Emergency Pause", gas: 0 },
      ];

      // Measure transfer
      const transferTx = await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
      operations[0].gas = (await transferTx.wait()).gasUsed;

      // Measure mint
      const mintTx = await secureToken.connect(compliance).mint(user2.address, ethers.utils.parseEther("500"));
      operations[1].gas = (await mintTx.wait()).gasUsed;

      // Measure burn
      await secureToken.transfer(user3.address, ethers.utils.parseEther("1000"));
      const burnTx = await secureToken.connect(user3).burn(ethers.utils.parseEther("100"));
      operations[2].gas = (await burnTx.wait()).gasUsed;

      // Measure role grant
      const roleTx = await baseSecurityContract.grantRole(ROLES.ORACLE_ROLE, user1.address);
      operations[3].gas = (await roleTx.wait()).gasUsed;

      // Measure compliance check
      const checkTx = await baseSecurityContract.performSecurityCheck("test_check");
      operations[4].gas = (await checkTx.wait()).gasUsed;

      // Measure emergency pause
      const pauseTx = await secureToken.emergencyPause("Test");
      operations[5].gas = (await pauseTx.wait()).gasUsed;

      console.log("\n=== Gas Usage Comparison ===");
      operations.forEach(op => {
        console.log(`${op.name}: ${op.gas} gas`);
      });

      // Verify all operations are within reasonable bounds
      operations.forEach(op => {
        expect(op.gas).to.be.lessThan(150000);
      });
    });

    it("Should provide gas usage statistics", async function () {
      const measurements = [];
      
      // Measure multiple similar operations
      for (let i = 0; i < 10; i++) {
        const tx = await secureToken.transfer(user1.address, ethers.utils.parseEther("100"));
        const receipt = await tx.wait();
        measurements.push(receipt.gasUsed);
      }
      
      const avgGas = measurements.reduce((a, b) => a.add(b), ethers.BigNumber.from(0)).div(measurements.length);
      const minGas = measurements.reduce((a, b) => a.lt(b) ? a : b);
      const maxGas = measurements.reduce((a, b) => a.gt(b) ? a : b);
      
      console.log("\n=== Gas Usage Statistics ===");
      console.log(`Average: ${avgGas} gas`);
      console.log(`Minimum: ${minGas} gas`);
      console.log(`Maximum: ${maxGas} gas`);
      console.log(`Range: ${maxGas.sub(minGas)} gas`);
      
      // Gas usage should be consistent
      const gasVariance = maxGas.sub(minGas);
      expect(gasVariance).to.be.lessThan(10000); // Less than 10k gas variance
    });
  });

  describe("Memory and Computation Optimization", function () {
    it("Should optimize loop operations", async function () {
      // Test role checking in a loop context
      const roles = [ROLES.ADMIN_ROLE, ROLES.COMPLIANCE_ROLE, ROLES.ORACLE_ROLE];
      
      const tx = await baseSecurityContract.hasAnyRole(user1.address, roles);
      const receipt = await tx.wait();
      
      console.log(`Role checking gas usage: ${receipt.gasUsed} gas`);
      
      // Role checking should be efficient even with multiple roles
      expect(receipt.gasUsed).to.be.lessThan(50000);
    });

    it("Should optimize event data", async function () {
      // Test event emission with various data sizes
      const tx = await secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("123456789"));
      const receipt = await tx.wait();
      
      console.log(`Event with large data gas usage: ${receipt.gasUsed} gas`);
      
      // Event emission should be efficient even with large data
      expect(receipt.gasUsed).to.be.lessThan(90000);
    });
  });

  describe("Upgrade Impact on Gas", function () {
    it("Should measure gas usage impact of upgrades", async function () {
      const MockSecureContractV2 = await ethers.getContractFactory("MockSecureContract");
      
      await baseSecurityContract.grantRole(
        ethers.utils.keccak256(ethers.utils.toUtf8Bytes("UPGRADER_ROLE")),
        admin.address
      );
      
      const upgradeTx = await upgrades.upgradeProxy(baseSecurityContract.address, MockSecureContractV2);
      const upgradeReceipt = await upgradeTx.wait();
      
      console.log(`Contract upgrade gas usage: ${upgradeReceipt.gasUsed} gas`);
      
      // Upgrades should be reasonably efficient
      expect(upgradeReceipt.gasUsed).to.be.lessThan(500000);
      
      // Test that post-upgrade operations still work efficiently
      const postUpgradeTx = await baseSecurityContract.setValue(100);
      const postUpgradeReceipt = await postUpgradeTx.wait();
      
      console.log(`Post-upgrade operation gas usage: ${postUpgradeReceipt.gasUsed} gas`);
      expect(postUpgradeReceipt.gasUsed).to.be.lessThan(100000);
    });
  });
});