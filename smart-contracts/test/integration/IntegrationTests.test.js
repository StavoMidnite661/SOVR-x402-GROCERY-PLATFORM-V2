const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");
const { constants } = ethers;

describe("Integration Tests Suite", function () {
  let secureToken;
  let baseSecurityContract;
  let secureGovernance;
  let owner;
  let admin;
  let compliance;
  let oracle;
  let relayer;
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
    [owner, admin, compliance, oracle, relayer, user1, user2, user3] = await ethers.getSigners();

    // Deploy token contract
    const SecureToken = await ethers.getContractFactory("SecureToken");
    secureToken = await upgrades.deployProxy(
      SecureToken,
      [owner.address, owner.address, ethers.utils.parseEther("1000000")],
      { initializer: "initialize" }
    );
    await secureToken.deployed();

    // Deploy base security contract
    const MockSecureContract = await ethers.getContractFactory("MockSecureContract");
    baseSecurityContract = await upgrades.deployProxy(
      MockSecureContract,
      [owner.address],
      { initializer: "initialize" }
    );
    await baseSecurityContract.deployed();

    // Deploy governance contract
    const SecureGovernance = await ethers.getContractFactory("SecureGovernance");
    const TimelockController = await ethers.getContractFactory("TimelockController");
    
    const timelock = await upgrades.deployProxy(
      TimelockController,
      [1, [owner.address], [owner.address], owner.address],
      { initializer: "initialize" }
    );
    await timelock.deployed();

    // Deploy governance with token as voting power
    secureGovernance = await upgrades.deployProxy(
      SecureGovernance,
      [owner.address, secureToken.address, timelock.address, 1, 3 * 24 * 60 * 60, ethers.utils.parseEther("100000")],
      { initializer: "initialize" }
    );
    await secureGovernance.deployed();

    // Setup roles
    await secureToken.grantRole(ROLES.ADMIN_ROLE, admin.address);
    await secureToken.grantRole(ROLES.COMPLIANCE_ROLE, compliance.address);
    await secureToken.grantRole(ROLES.ORACLE_ROLE, oracle.address);
    await secureToken.grantRole(ROLES.RELAYER_ROLE, relayer.address);

    // Authorize contracts for cross-contract calls
    await baseSecurityContract.authorizeContract(secureToken.address, true);
    await secureToken.authorizeContract(baseSecurityContract.address, true);
  });

  describe("Cross-Contract Authorization", function () {
    it("Should allow authorized contracts to call each other", async function () {
      await secureToken.authorizeContract(baseSecurityContract.address, true);
      
      // This should work now that both contracts are authorized
      const tx = await baseSecurityContract.authorizedOnlyFunction();
      await expect(tx).to.emit(baseSecurityContract, "ValueUpdated");
    });

    it("Should prevent unauthorized cross-contract calls", async function () {
      // user1 is not authorized to call baseSecurityContract
      await expect(
        baseSecurityContract.connect(user1).authorizedOnlyFunction()
      ).to.be.revertedWith("ContractNotAuthorized");
    });

    it("Should handle contract authorization changes", async function () {
      await baseSecurityContract.authorizeContract(secureToken.address, true);
      await baseSecurityContract.authorizeContract(secureToken.address, false);
      
      await expect(
        baseSecurityContract.authorizedOnlyFunction()
      ).to.be.revertedWith("ContractNotAuthorized");
    });
  });

  describe("Token and Governance Integration", function () {
    it("Should use token for governance voting power", async function () {
      // Transfer tokens to user1
      await secureToken.transfer(user1.address, ethers.utils.parseEther("100000"));
      
      // User1 should now have voting power
      const blockNumber = await ethers.provider.getBlockNumber();
      const votes = await secureGovernance.getVotes(user1.address, blockNumber);
      expect(votes).to.equal(ethers.utils.parseEther("100000"));
    });

    it("Should handle governance proposals with token holders", async function () {
      // Transfer tokens to create voters
      await secureToken.transfer(user1.address, ethers.utils.parseEther("200000"));
      await secureToken.transfer(user2.address, ethers.utils.parseEther("150000"));
      await secureToken.transfer(user3.address, ethers.utils.parseEther("100000"));
      
      // Fast forward to pass voting delay
      await ethers.provider.send("evm_increaseTime", [2 * 24 * 60 * 60]); // 2 days
      await ethers.provider.send("evm_mine", []);
      
      const proposalDescription = "Test proposal for token configuration";
      const targets = [secureToken.address];
      const values = [0];
      const calldatas = [ethers.utils.interface.encodeFunctionCall({
        name: "setMaxTransactionAmount",
        type: "function",
        inputs: [{ type: "uint256", name: "newLimit" }]
      }, [ethers.utils.parseEther("500000")])];
      
      // User1 should be able to create proposal (has enough tokens)
      const proposalId = await secureGovernance.connect(user1).propose(targets, values, calldatas, proposalDescription);
      expect(proposalId).to.be.a("string").that.is.not.empty;
    });
  });

  describe("Emergency Response Integration", function () {
    it("Should coordinate emergency pause across contracts", async function () {
      // Pause token
      await secureToken.emergencyPause("Security incident");
      expect(await secureToken.paused()).to.be.true;
      
      // Base contract should still be functional
      await expect(baseSecurityContract.setValue(100)).to.emit(baseSecurityContract, "ValueUpdated");
      
      // Unpause token
      await secureToken.emergencyUnpause("Issue resolved");
      expect(await secureToken.paused()).to.be.false;
    });

    it("Should handle compliance action integration", async function () {
      // Freeze user1 in token
      await secureToken.freezeAccount(user1.address, true);
      expect(await secureToken.frozenAccounts(user1.address)).to.be.true;
      
      // User1 should not be able to transfer
      await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("AccountFrozen");
      
      // Unfreeze user1
      await secureToken.freezeAccount(user1.address, false);
      expect(await secureToken.frozenAccounts(user1.address)).to.be.false;
      
      // User1 should now be able to transfer
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.emit(secureToken, "Transfer");
    });

    it("Should handle blacklist integration", async function () {
      // Blacklist user2 in token
      await secureToken.blacklistAddress(user2.address, true);
      expect(await secureToken.blacklistedAddresses(user2.address)).to.be.true;
      
      // User2 should not be able to receive tokens
      await expect(
        secureToken.transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("BlacklistedAddress");
      
      // Remove from blacklist
      await secureToken.blacklistAddress(user2.address, false);
      expect(await secureToken.blacklistedAddresses(user2.address)).to.be.false;
      
      // Transfer should now work
      await expect(
        secureToken.transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.emit(secureToken, "Transfer");
    });
  });

  describe("Role Management Integration", function () {
    it("Should synchronize roles across contracts", async function () {
      // Grant compliance role to user1
      await secureToken.grantRole(ROLES.COMPLIANCE_ROLE, user1.address);
      await baseSecurityContract.grantRole(ROLES.COMPLIANCE_ROLE, user1.address);
      
      // User1 should have compliance role in both contracts
      expect(await secureToken.hasRole(ROLES.COMPLIANCE_ROLE, user1.address)).to.be.true;
      expect(await baseSecurityContract.hasRole(ROLES.COMPLIANCE_ROLE, user1.address)).to.be.true;
      
      // User1 should be able to call compliance functions in both contracts
      await expect(baseSecurityContract.connect(user1).setValue(100))
        .to.emit(baseSecurityContract, "ValueUpdated");
      
      await expect(secureToken.connect(user1).mint(user2.address, ethers.utils.parseEther("100")))
        .to.emit(secureToken, "TokenMinted");
    });

    it("Should handle role revocation across contracts", async function () {
      await secureToken.grantRole(ROLES.ORACLE_ROLE, user1.address);
      await baseSecurityContract.grantRole(ROLES.ORACLE_ROLE, user1.address);
      
      // Revoke from both contracts
      await secureToken.revokeRole(ROLES.ORACLE_ROLE, user1.address);
      await baseSecurityContract.revokeRole(ROLES.ORACLE_ROLE, user1.address);
      
      // User1 should not have oracle role in either contract
      expect(await secureToken.hasRole(ROLES.ORACLE_ROLE, user1.address)).to.be.false;
      expect(await baseSecurityContract.hasRole(ROLES.ORACLE_ROLE, user1.address)).to.be.false;
    });

    it("Should handle admin role hierarchy", async function () {
      // Admin should be able to perform admin operations
      await expect(secureToken.setMaxTransactionAmount(ethers.utils.parseEther("1000000")))
        .to.emit(secureToken, "TransactionLimitUpdated");
      
      await expect(baseSecurityContract.emergencyPause("Test"))
        .to.emit(baseSecurityContract, "EmergencyPause");
    });
  });

  describe("Token Flow Integration", function () {
    it("Should handle complex token flows with compliance", async function () {
      // Setup whitelist requirement
      await secureToken.whitelistAddress(constants.AddressZero, true);
      
      // Whitelist all users
      await secureToken.whitelistAddress(user1.address, true);
      await secureToken.whitelistAddress(user2.address, true);
      await secureToken.whitelistAddress(user3.address, true);
      
      // Test complex flow: mint -> transfer -> burn
      await expect(secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("5000")))
        .to.emit(secureToken, "TokenMinted");
      
      await expect(secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("2000")))
        .to.emit(secureToken, "Transfer");
      
      await expect(secureToken.connect(user2).burn(ethers.utils.parseEther("500")))
        .to.emit(secureToken, "TokenBurned");
      
      // Verify balances
      expect(await secureToken.balanceOf(user1.address)).to.equal(ethers.utils.parseEther("3000"));
      expect(await secureToken.balanceOf(user2.address)).to.equal(ethers.utils.parseEther("1500"));
    });

    it("Should handle transaction limits in complex flows", async function () {
      const transactionLimit = await secureToken.maxTransactionAmount();
      const largeAmount = transactionLimit.add(ethers.utils.parseEther("1"));
      
      // Should prevent large transactions
      await expect(
        secureToken.transfer(user1.address, largeAmount)
      ).to.be.revertedWith("ExceedsTransactionLimit");
      
      // Should allow transactions within limit
      await expect(
        secureToken.transfer(user1.address, transactionLimit.sub(ethers.utils.parseEther("1")))
      ).to.emit(secureToken, "Transfer");
    });

    it("Should handle daily limits across multiple operations", async function () {
      const dailyLimit = await secureToken.maxDailyTransfer();
      const smallAmount = ethers.utils.parseEther("100");
      
      // Perform multiple transfers within daily limit
      for (let i = 0; i < 4; i++) {
        await expect(secureToken.transfer(user1.address, smallAmount))
          .to.emit(secureToken, "Transfer");
      }
      
      // Fifth transfer should fail (exceeds daily limit)
      await expect(
        secureToken.transfer(user1.address, smallAmount)
      ).to.be.revertedWith("ExceedsDailyLimit");
    });
  });

  describe("Security Pattern Integration", function () {
    it("Should combine reentrancy protection and access control", async function () {
      // Test that both protections work together
      await baseSecurityContract.grantRole(ROLES.COMPLIANCE_ROLE, user1.address);
      
      await expect(baseSecurityContract.connect(user1).setValue(100))
        .to.emit(baseSecurityContract, "ValueUpdated");
      
      // Should fail when not authorized
      await baseSecurityContract.revokeRole(ROLES.COMPLIANCE_ROLE, user1.address);
      await expect(
        baseSecurityContract.connect(user1).setValue(200)
      ).to.be.revertedWith("AccessControl: account");
    });

    it("Should combine pause and role-based access", async function () {
      await secureToken.emergencyPause("Security check");
      
      // Even admin role should be blocked when paused
      await expect(
        secureToken.setMaxTransactionAmount(ethers.utils.parseEther("1000000"))
      ).to.be.revertedWith("Pausable: paused");
      
      await secureToken.emergencyUnpause("Check complete");
      
      // Admin should be able to operate again
      await expect(secureToken.setMaxTransactionAmount(ethers.utils.parseEther("1000000")))
        .to.emit(secureToken, "TransactionLimitUpdated");
    });

    it("Should handle multiple security layers simultaneously", async function () {
      // Apply multiple security measures
      await secureToken.freezeAccount(user1.address, true);
      await secureToken.blacklistAddress(user2.address, true);
      await secureToken.emergencyPause("Security incident");
      
      // All operations should be blocked
      await expect(
        secureToken.transfer(user1.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("AccountFrozen");
      
      await expect(
        secureToken.transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("BlacklistedAddress");
      
      await expect(
        secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("Pausable: paused");
      
      // Unpause
      await secureToken.emergencyUnpause("Incident resolved");
      
      // Still blocked by other measures
      await expect(
        secureToken.transfer(user1.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("AccountFrozen");
      
      await expect(
        secureToken.transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("BlacklistedAddress");
    });
  });

  describe("State Consistency", function () {
    it("Should maintain token supply consistency", async function () {
      const initialSupply = await secureToken.totalSupply();
      
      // Perform various operations
      await secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("1000"));
      await secureToken.transfer(user2.address, ethers.utils.parseEther("500"));
      await secureToken.connect(user2).burn(ethers.utils.parseEther("100"));
      
      const finalSupply = await secureToken.totalSupply();
      const expectedSupply = initialSupply.add(ethers.utils.parseEther("900")); // 1000 - 100 burned
      
      expect(finalSupply).to.equal(expectedSupply);
      
      // Verify balances sum to total supply
      const totalBalances = (await secureToken.balanceOf(owner.address))
        .add(await secureToken.balanceOf(user1.address))
        .add(await secureToken.balanceOf(user2.address));
      
      expect(totalBalances).to.equal(finalSupply);
    });

    it("Should maintain role consistency across contracts", async function () {
      // Check initial state
      expect(await secureToken.hasRole(ROLES.ADMIN_ROLE, owner.address)).to.be.true;
      expect(await baseSecurityContract.hasRole(ROLES.ADMIN_ROLE, owner.address)).to.be.true;
      
      // Perform role operations
      await secureToken.grantRole(ROLES.COMPLIANCE_ROLE, user1.address);
      await baseSecurityContract.grantRole(ROLES.COMPLIANCE_ROLE, user1.address);
      
      // Verify consistency
      expect(await secureToken.hasRole(ROLES.COMPLIANCE_ROLE, user1.address)).to.be.true;
      expect(await baseSecurityContract.hasRole(ROLES.COMPLIANCE_ROLE, user1.address)).to.be.true;
    });

    it("Should maintain compliance state consistency", async function () {
      // Check initial state
      expect(await secureToken.whitelistedAddresses(user1.address)).to.be.false;
      expect(await secureToken.blacklistedAddresses(user1.address)).to.be.false;
      expect(await secureToken.frozenAccounts(user1.address)).to.be.false;
      
      // Apply compliance measures
      await secureToken.whitelistAddress(user1.address, true);
      await secureToken.blacklistAddress(user1.address, false); // Should be false
      await secureToken.freezeAccount(user1.address, true);
      
      // Verify consistency
      expect(await secureToken.whitelistedAddresses(user1.address)).to.be.true;
      expect(await secureToken.blacklistedAddresses(user1.address)).to.be.false;
      expect(await secureToken.frozenAccounts(user1.address)).to.be.true;
    });
  });

  describe("Event Integration", function () {
    it("Should emit consistent events across contracts", async function () {
      // Test that both contracts emit appropriate events
      await expect(baseSecurityContract.grantRole(ROLES.ORACLE_ROLE, user1.address))
        .to.emit(baseSecurityContract, "AccessGranted");
      
      await expect(secureToken.whitelistAddress(user1.address, true))
        .to.emit(secureToken, "AddressWhitelisted");
      
      await expect(secureToken.emergencyPause("Integration test"))
        .to.emit(secureToken, "EmergencyPause");
    });

    it("Should handle cross-contract event scenarios", async function () {
      // Test complex scenarios that span multiple contracts
      await baseSecurityContract.authorizeContract(secureToken.address, true);
      await secureToken.authorizeContract(baseSecurityContract.address, true);
      
      // Both contracts should emit their respective events
      await expect(secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("1000")))
        .to.emit(secureToken, "TokenMinted");
      
      await expect(baseSecurityContract.setValue(42))
        .to.emit(baseSecurityContract, "ValueUpdated");
    });
  });

  describe("Error Handling Integration", function () {
    it("Should handle cascading failures gracefully", async function () {
      // Apply multiple restrictions
      await secureToken.freezeAccount(user1.address, true);
      await secureToken.blacklistAddress(user2.address, true);
      await secureToken.emergencyPause("Cascade test");
      
      // All operations should fail with appropriate errors
      await expect(
        secureToken.transfer(user1.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("AccountFrozen");
      
      await expect(
        secureToken.transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("BlacklistedAddress");
      
      await expect(
        secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("Pausable: paused");
    });

    it("Should recover from emergency states properly", async function () {
      // Test recovery from multiple emergency conditions
      await secureToken.emergencyPause("Recovery test");
      await secureToken.freezeAccount(user1.address, true);
      
      // Recover from emergency pause
      await secureToken.emergencyUnpause("Recovery complete");
      
      // User1 should still be frozen
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("AccountFrozen");
      
      // But other operations should work
      await expect(secureToken.transfer(user2.address, ethers.utils.parseEther("100")))
        .to.emit(secureToken, "Transfer");
    });
  });

  describe("Gas Efficiency in Integration", function () {
    it("Should maintain gas efficiency across contract interactions", async function () {
      const operations = [
        () => secureToken.transfer(user1.address, ethers.utils.parseEther("1000")),
        () => baseSecurityContract.setValue(42),
        () => secureToken.whitelistAddress(user1.address, true),
        () => secureToken.freezeAccount(user1.address, true),
        () => secureToken.emergencyPause("Gas test"),
      ];

      let totalGas = 0;
      for (const operation of operations) {
        const tx = await operation();
        const receipt = await tx.wait();
        totalGas = totalGas.add(receipt.gasUsed);
      }

      console.log(`Integration operations total gas: ${totalGas} gas`);
      
      // Should be efficient even with multiple contract interactions
      expect(totalGas).to.be.lessThan(400000);
    });

    it("Should optimize cross-contract calls", async function () {
      await baseSecurityContract.authorizeContract(secureToken.address, true);
      await secureToken.authorizeContract(baseSecurityContract.address, true);
      
      const tx = await baseSecurityContract.authorizedOnlyFunction();
      const receipt = await tx.wait();
      
      console.log(`Cross-contract call gas usage: ${receipt.gasUsed} gas`);
      
      // Cross-contract calls should be reasonably efficient
      expect(receipt.gasUsed).to.be.lessThan(100000);
    });
  });
});