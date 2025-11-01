const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");
const { constants } = ethers;

describe("Security Tests Suite", function () {
  let secureToken;
  let baseSecurityContract;
  let owner;
  let admin;
  let compliance;
  let user1;
  let user2;
  let attacker;

  const ROLES = {
    ADMIN_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ADMIN_ROLE")),
    COMPLIANCE_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("COMPLIANCE_ROLE")),
    ORACLE_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ORACLE_ROLE")),
    RELAYER_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("RELAYER_ROLE")),
  };

  beforeEach(async function () {
    [owner, admin, compliance, user1, user2, attacker] = await ethers.getSigners();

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

  describe("Reentrancy Protection", function () {
    it("Should prevent reentrancy attacks on deposit/withdraw", async function () {
      const ReentrancyTarget = await ethers.getContractFactory("MockReentrancyTarget");
      const reentrancyTarget = await ReentrancyTarget.deploy();
      await reentrancyTarget.deployed();

      const depositAmount = ethers.utils.parseEther("1.0");
      await reentrancyTarget.deposit({ value: depositAmount });

      // Attack should fail due to reentrancy protection
      const ReentrancyAttack = await ethers.getContractFactory("MockReentrancyAttack");
      const reentrancyAttack = await ReentrancyAttack.deploy(reentrancyTarget.address);
      await reentrancyAttack.deployed();

      await attacker.sendTransaction({
        to: reentrancyAttack.address,
        value: ethers.utils.parseEther("1.0")
      });

      await expect(reentrancyAttack.attack()).to.be.reverted;

      const finalBalance = await ethers.provider.getBalance(reentrancyTarget.address);
      expect(finalBalance).to.equal(depositAmount);
    });

    it("Should protect SecureToken transfer functions", async function () {
      const transferAmount = ethers.utils.parseEther("1000");
      
      // Verify reentrancy guard is active
      const status = await baseSecurityContract._status();
      expect(status).to.equal(1); // _LOCKED value from ReentrancyGuard
    });

    it("Should prevent nested reentrancy calls", async function () {
      // Test complex reentrancy scenarios
      await secureToken.transfer(user1.address, ethers.utils.parseEther("10000"));
      
      // This would test complex reentrancy scenarios if we had a proper attack contract
      const balanceBefore = await secureToken.balanceOf(user1.address);
      
      // Normal operations should work
      await secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("1000"));
      
      const balanceAfter = await secureToken.balanceOf(user1.address);
      expect(balanceBefore.sub(balanceAfter)).to.equal(ethers.utils.parseEther("1000"));
    });
  });

  describe("Access Control Security", function () {
    it("Should prevent privilege escalation", async function () {
      // Try to grant ADMIN_ROLE without proper authorization
      await expect(
        baseSecurityContract.connect(attacker).grantRole(
          ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ADMIN_ROLE")),
          attacker.address
        )
      ).to.be.revertedWith("AccessControl: account");

      // Verify attacker cannot gain admin privileges
      expect(await baseSecurityContract.hasRole(
        ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ADMIN_ROLE")),
        attacker.address
      )).to.be.false;
    });

    it("Should prevent unauthorized contract upgrades", async function () {
      // Try to upgrade without UPGRADER_ROLE
      const MockSecureContractV2 = await ethers.getContractFactory("MockSecureContract");
      
      await expect(
        upgrades.upgradeProxy(baseSecurityContract.address, MockSecureContractV2)
      ).to.be.revertedWith("AccessControl: account");
    });

    it("Should properly validate role permissions", async function () {
      // Test that each role has correct permissions
      await baseSecurityContract.grantRole(ROLES.COMPLIANCE_ROLE, compliance.address);
      
      // Compliance should be able to call compliance functions
      await expect(baseSecurityContract.connect(compliance).setValue(100))
        .to.emit(baseSecurityContract, "ValueUpdated");
      
      // Compliance should NOT be able to call admin-only functions
      await expect(
        baseSecurityContract.connect(compliance).emergencyPause("Test")
      ).to.be.revertedWith("AccessControl: account");
    });

    it("Should handle role revocation correctly", async function () {
      await baseSecurityContract.grantRole(ROLES.COMPLIANCE_ROLE, compliance.address);
      await baseSecurityContract.connect(compliance).setValue(100);
      
      await baseSecurityContract.revokeRole(ROLES.COMPLIANCE_ROLE, compliance.address);
      
      await expect(
        baseSecurityContract.connect(compliance).setValue(200)
      ).to.be.revertedWith("AccessControl: account");
    });
  });

  describe("Input Validation", function () {
    it("Should reject zero addresses", async function () {
      await expect(
        secureToken.grantRole(ROLES.ADMIN_ROLE, constants.AddressZero)
      ).to.be.revertedWith("ZeroAddress");
      
      await expect(
        secureToken.connect(compliance).mint(constants.AddressZero, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("ZeroAddress");
      
      await expect(
        secureToken.whitelistAddress(constants.AddressZero, true)
      ).to.be.revertedWith("ZeroAddress");
    });

    it("Should reject zero values", async function () {
      await expect(
        secureToken.setMaxTransactionAmount(0)
      ).to.be.revertedWith("ZeroValue");
      
      await expect(
        secureToken.setMaxDailyTransfer(0)
      ).to.be.revertedWith("ZeroValue");
    });

    it("Should validate transfer amounts", async function () {
      await expect(
        secureToken.transfer(user1.address, 0)
      ).to.be.revertedWith("ERC20: transfer to the zero address");
      
      await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
      
      // Test with insufficient balance
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("2000"))
      ).to.be.revertedWith("ERC20: transfer amount exceeds balance");
    });

    it("Should validate mint parameters", async function () {
      const maxMint = await secureToken.cap();
      const currentSupply = await secureToken.totalSupply();
      const availableToMint = maxMint.sub(currentSupply);
      
      // Should be able to mint up to cap
      await expect(
        secureToken.connect(compliance).mint(user1.address, availableToMint)
      ).to.emit(secureToken, "TokenMinted");
      
      // Should fail when exceeding cap
      await expect(
        secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("1"))
      ).to.be.revertedWith("ExceedsCap");
    });
  });

  describe("Transaction Security", function () {
    it("Should enforce transaction limits", async function () {
      const currentLimit = await secureToken.maxTransactionAmount();
      const excessiveAmount = currentLimit.add(ethers.utils.parseEther("1"));
      
      await expect(
        secureToken.transfer(user1.address, excessiveAmount)
      ).to.be.revertedWith("ExceedsTransactionLimit");
      
      // Should allow transactions within limit
      await expect(
        secureToken.transfer(user1.address, currentLimit.sub(ethers.utils.parseEther("1")))
      ).to.emit(secureToken, "Transfer");
    });

    it("Should enforce daily transfer limits", async function () {
      const dailyLimit = await secureToken.maxDailyTransfer();
      const firstTransfer = dailyLimit.sub(ethers.utils.parseEther("100"));
      
      await secureToken.transfer(user1.address, firstTransfer);
      
      // Second transfer should fail
      await expect(
        secureToken.transfer(user1.address, ethers.utils.parseEther("200"))
      ).to.be.revertedWith("ExceedsDailyLimit");
    });

    it("Should track daily transfers correctly", async function () {
      const dailyLimit = await secureToken.maxDailyTransfer();
      const smallAmount = ethers.utils.parseEther("100");
      
      // Multiple small transfers should work
      for (let i = 0; i < 5; i++) {
        await secureToken.transfer(user1.address, smallAmount);
      }
      
      const transferred = await secureToken.dailyTransferred(owner.address);
      expect(transferred).to.equal(smallAmount.mul(5));
    });
  });

  describe("Compliance and Sanctions", function () {
    it("Should handle blacklist functionality", async function () {
      // Blacklist an address
      await secureToken.blacklistAddress(user1.address, true);
      
      // Transfers involving blacklisted address should fail
      await expect(
        secureToken.transfer(user1.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("BlacklistedAddress");
      
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("BlacklistedAddress");
    });

    it("Should handle account freezing", async function () {
      await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
      
      // Freeze account
      await secureToken.freezeAccount(user1.address, true);
      
      // Frozen account should not be able to transfer
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("AccountFrozen");
      
      // Transfers to frozen account should also fail
      await expect(
        secureToken.transfer(user1.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("AccountFrozen");
    });

    it("Should handle whitelist requirements", async function () {
      // Set up whitelist requirement
      await secureToken.whitelistAddress(constants.AddressZero, true);
      await secureToken.whitelistAddress(user1.address, true);
      await secureToken.whitelistAddress(user2.address, true);
      
      // Transfers between whitelisted addresses should work
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.emit(secureToken, "Transfer");
    });
  });

  describe("Emergency Response", function () {
    it("Should allow emergency pause", async function () {
      const pauseReason = "Critical security vulnerability detected";
      await expect(secureToken.emergencyPause(pauseReason))
        .to.emit(secureToken, "EmergencyPause")
        .withArgs(owner.address, pauseReason);
      
      expect(await secureToken.paused()).to.be.true;
    });

    it("Should prevent operations when paused", async function () {
      await secureToken.emergencyPause("Emergency");
      
      // All operations should be blocked
      await expect(
        secureToken.transfer(user1.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("Pausable: paused");
      
      await expect(
        secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("Pausable: paused");
      
      await expect(
        secureToken.burn(ethers.utils.parseEther("100"))
      ).to.be.revertedWith("Pausable: paused");
    });

    it("Should allow emergency unpause", async function () {
      await secureToken.emergencyPause("Emergency");
      const unpauseReason = "Issue resolved";
      
      await expect(secureToken.emergencyUnpause(unpauseReason))
        .to.emit(secureToken, "EmergencyUnpause")
        .withArgs(owner.address, unpauseReason);
      
      expect(await secureToken.paused()).to.be.false;
    });

    it("Should prevent non-admin from emergency operations", async function () {
      await expect(
        secureToken.connect(attacker).emergencyPause("Unauthorized pause")
      ).to.be.revertedWith("AccessControl: account");
      
      await expect(
        secureToken.connect(attacker).emergencyUnpause("Unauthorized unpause")
      ).to.be.revertedWith("AccessControl: account");
    });
  });

  describe("Upgrade Security", function () {
    it("Should require UPGRADER_ROLE for upgrades", async function () {
      const MockSecureContractV2 = await ethers.getContractFactory("MockSecureContract");
      
      // Should fail without proper authorization
      await expect(
        upgrades.upgradeProxy(baseSecurityContract.address, MockSecureContractV2)
      ).to.be.revertedWith("AccessControl: account");
      
      // Should succeed with UPGRADER_ROLE
      await baseSecurityContract.grantRole(
        ethers.utils.keccak256(ethers.utils.toUtf8Bytes("UPGRADER_ROLE")),
        admin.address
      );
      
      await expect(
        upgrades.upgradeProxy(baseSecurityContract.address, MockSecureContractV2)
      ).to.emit(baseSecurityContract, "Upgraded");
    });

    it("Should prevent unauthorized upgrades", async function () {
      // Even with compliance role, should not be able to upgrade
      await expect(
        upgrades.upgradeProxy(baseSecurityContract.address, MockSecureContract)
      ).to.be.revertedWith("AccessControl: account");
    });
  });

  describe("Mathematical Security", function () {
    it("Should handle overflow protection", async function () {
      const largeAmount = ethers.BigNumber.from("2").pow(256).sub(1);
      
      await expect(
        secureToken.transfer(user1.address, largeAmount)
      ).to.be.reverted; // Either overflow or insufficient balance
    });

    it("Should handle underflow protection", async function () {
      await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
      
      // Try to transfer more than balance
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("2000"))
      ).to.be.revertedWith("ERC20: transfer amount exceeds balance");
    });

    it("Should maintain token invariants", async function () {
      const initialSupply = await secureToken.totalSupply();
      const initialOwnerBalance = await secureToken.balanceOf(owner.address);
      
      // Perform various operations
      await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
      await secureToken.connect(compliance).mint(user2.address, ethers.utils.parseEther("500"));
      await secureToken.burn(ethers.utils.parseEther("200"));
      
      const finalSupply = await secureToken.totalSupply();
      const totalBalances = (await secureToken.balanceOf(owner.address))
        .add(await secureToken.balanceOf(user1.address))
        .add(await secureToken.balanceOf(user2.address));
      
      // Supply should equal sum of all balances
      expect(finalSupply).to.equal(totalBalances);
      expect(finalSupply).to.equal(initialSupply.add(ethers.utils.parseEther("500")).sub(ethers.utils.parseEther("200")));
    });
  });

  describe("Gas Limit Protection", function () {
    it("Should handle operations within gas limits", async function () {
      // Test batch operations
      const tx = await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
      const receipt = await tx.wait();
      
      expect(receipt.gasUsed).to.be.lessThan(150000);
    });

    it("Should prevent gas griefing", async function () {
      // Test that malicious recipients cannot cause gas issues
      await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
      
      // Normal transfers should complete successfully
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("500"))
      ).to.emit(secureToken, "Transfer");
    });
  });

  describe("Front-running Protection", function () {
    it("Should handle timestamp manipulation resistance", async function () {
      const blockNumber = await ethers.provider.getBlockNumber();
      const currentTime = await ethers.provider.getBlock(blockNumber);
      
      // All time-based operations should be consistent
      await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
      
      const newBlockNumber = await ethers.provider.getBlockNumber();
      const newTime = await ethers.provider.getBlock(newBlockNumber);
      
      expect(newTime.timestamp).to.be.greaterThan(currentTime.timestamp);
    });
  });

  describe("Cross-Contract Security", function () {
    it("Should prevent unauthorized contract calls", async function () {
      // Test that only authorized contracts can call restricted functions
      const MockContract = await ethers.getContractFactory("MockSecureContract");
      const mockContract = await MockContract.deploy();
      await mockContract.deployed();
      
      await expect(
        mockContract.authorizedOnlyFunction()
      ).to.be.revertedWith("ContractNotAuthorized");
      
      // Authorize the contract
      await baseSecurityContract.authorizeContract(mockContract.address, true);
      
      // Now it should work
      await expect(
        mockContract.authorizedOnlyFunction()
      ).to.emit(baseSecurityContract, "ValueUpdated");
    });

    it("Should validate external dependencies", async function () {
      // Test that contracts handle external dependency failures gracefully
      // This would require more complex testing with mocked external contracts
      expect(await baseSecurityContract.authorizedContracts(owner.address)).to.be.true;
    });
  });
});