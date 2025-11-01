const { expect } = require("chai");
const { ethers, upgrades } = require("hardhat");
const { constants } = ethers;

describe("SecureToken", function () {
  let secureToken;
  let owner;
  let admin;
  let compliance;
  let oracle;
  let user1;
  let user2;
  let blacklistedUser;
  let frozenUser;

  const ROLES = {
    ADMIN_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ADMIN_ROLE")),
    COMPLIANCE_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("COMPLIANCE_ROLE")),
    ORACLE_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ORACLE_ROLE")),
    RELAYER_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("RELAYER_ROLE")),
  };

  const INITIAL_SUPPLY = ethers.utils.parseEther("1000000");
  const TOKEN_CAP = ethers.utils.parseEther("1000000000");

  beforeEach(async function () {
    [owner, admin, compliance, oracle, user1, user2, blacklistedUser, frozenUser] = await ethers.getSigners();

    const SecureToken = await ethers.getContractFactory("SecureToken");
    secureToken = await upgrades.deployProxy(
      SecureToken,
      [owner.address, owner.address, INITIAL_SUPPLY],
      { initializer: "initialize" }
    );
    await secureToken.deployed();

    // Setup roles
    await secureToken.grantRole(ROLES.ADMIN_ROLE, admin.address);
    await secureToken.grantRole(ROLES.COMPLIANCE_ROLE, compliance.address);
    await secureToken.grantRole(ROLES.ORACLE_ROLE, oracle.address);
  });

  describe("Token Initialization", function () {
    it("Should initialize with correct parameters", async function () {
      expect(await secureToken.name()).to.equal("Secure Token");
      expect(await secureToken.symbol()).to.equal("STKN");
      expect(await secureToken.cap()).to.equal(TOKEN_CAP);
      expect(await secureToken.totalSupply()).to.equal(INITIAL_SUPPLY);
      expect(await secureToken.balanceOf(owner.address)).to.equal(INITIAL_SUPPLY);
    });

    it("Should not allow reinitialization", async function () {
      await expect(
        secureToken.initialize(
          admin.address,
          admin.address,
          INITIAL_SUPPLY
        )
      ).to.be.revertedWith("Initializable: contract is already initialized");
    });
  });

  describe("Minting and Burning", function () {
    it("Should allow compliance role to mint tokens", async function () {
      const mintAmount = ethers.utils.parseEther("1000");
      await secureToken.connect(compliance).mint(user1.address, mintAmount);
      
      expect(await secureToken.balanceOf(user1.address)).to.equal(mintAmount);
      expect(await secureToken.totalSupply()).to.equal(INITIAL_SUPPLY.add(mintAmount));
      
      await expect(secureToken.connect(compliance).mint(user1.address, mintAmount))
        .to.emit(secureToken, "TokenMinted")
        .withArgs(user1.address, mintAmount, compliance.address);
    });

    it("Should allow admin to mint tokens", async function () {
      const mintAmount = ethers.utils.parseEther("500");
      await secureToken.mint(user2.address, mintAmount);
      
      expect(await secureToken.balanceOf(user2.address)).to.equal(mintAmount);
    });

    it("Should prevent unauthorized minting", async function () {
      const mintAmount = ethers.utils.parseEther("100");
      await expect(
        secureToken.connect(user1).mint(user2.address, mintAmount)
      ).to.be.revertedWith("AccessControl: account");
    });

    it("Should prevent minting beyond cap", async function () {
      const largeMint = TOKEN_CAP.sub(INITIAL_SUPPLY).add(ethers.utils.parseEther("1"));
      await expect(
        secureToken.connect(compliance).mint(user1.address, largeMint)
      ).to.be.revertedWith("ExceedsCap");
    });

    it("Should allow burning tokens", async function () {
      const burnAmount = ethers.utils.parseEther("100");
      const initialBalance = await secureToken.balanceOf(owner.address);
      
      await secureToken.burn(burnAmount);
      
      expect(await secureToken.balanceOf(owner.address)).to.equal(initialBalance.sub(burnAmount));
      expect(await secureToken.totalSupply()).to.equal(INITIAL_SUPPLY.sub(burnAmount));
      
      await expect(secureToken.burn(burnAmount))
        .to.emit(secureToken, "TokenBurned")
        .withArgs(owner.address, burnAmount, owner.address);
    });

    it("Should allow emergency burning of frozen accounts", async function () {
      await secureToken.freezeAccount(frozenUser.address, true);
      await secureToken.connect(compliance).mint(frozenUser.address, ethers.utils.parseEther("200"));
      
      await secureToken.emergencyBurn(frozenUser.address, ethers.utils.parseEther("100"));
      
      expect(await secureToken.balanceOf(frozenUser.address)).to.equal(ethers.utils.parseEther("100"));
    });
  });

  describe("Transfer Restrictions", function () {
    beforeEach(async function () {
      await secureToken.transfer(user1.address, ethers.utils.parseEther("10000"));
      await secureToken.transfer(user2.address, ethers.utils.parseEther("5000"));
    });

    it("Should allow normal transfers", async function () {
      const transferAmount = ethers.utils.parseEther("1000");
      await secureToken.connect(user1).transfer(user2.address, transferAmount);
      
      expect(await secureToken.balanceOf(user1.address)).to.equal(ethers.utils.parseEther("9000"));
      expect(await secureToken.balanceOf(user2.address)).to.equal(ethers.utils.parseEther("6000"));
    });

    it("Should prevent transfers when paused", async function () {
      await secureToken.emergencyPause("Maintenance");
      
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("1000"))
      ).to.be.revertedWith("Pausable: paused");
    });

    it("Should prevent transfers from frozen accounts", async function () {
      await secureToken.freezeAccount(user1.address, true);
      
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("1000"))
      ).to.be.revertedWith("AccountFrozen");
    });

    it("Should prevent transfers to frozen accounts", async function () {
      await secureToken.freezeAccount(user2.address, true);
      
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("1000"))
      ).to.be.revertedWith("AccountFrozen");
    });

    it("Should prevent transfers involving blacklisted addresses", async function () {
      await secureToken.blacklistAddress(blacklistedUser.address, true);
      
      await expect(
        secureToken.connect(user1).transfer(blacklistedUser.address, ethers.utils.parseEther("1000"))
      ).to.be.revertedWith("BlacklistedAddress");
      
      await expect(
        secureToken.connect(blacklistedUser).transfer(user1.address, ethers.utils.parseEther("1000"))
      ).to.be.revertedWith("BlacklistedAddress");
    });

    it("Should enforce transaction limits", async function () {
      const largeAmount = ethers.utils.parseEther("2000000"); // More than default limit
      
      await expect(
        secureToken.connect(user1).transfer(user2.address, largeAmount)
      ).to.be.revertedWith("ExceedsTransactionLimit");
    });

    it("Should enforce daily transfer limits", async function () {
      const dailyLimit = await secureToken.maxDailyTransfer();
      const firstTransfer = dailyLimit.sub(ethers.utils.parseEther("100"));
      
      // First transfer should succeed
      await secureToken.connect(user1).transfer(user2.address, firstTransfer);
      
      // Second transfer should fail (exceeds daily limit)
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("200"))
      ).to.be.revertedWith("ExceedsDailyLimit");
    });
  });

  describe("Whitelist and Blacklist", function () {
    it("Should whitelist addresses", async function () {
      await secureToken.whitelistAddress(user1.address, true);
      expect(await secureToken.whitelistedAddresses(user1.address)).to.be.true;
      
      await expect(secureToken.whitelistAddress(user1.address, true))
        .to.emit(secureToken, "AddressWhitelisted")
        .withArgs(user1.address, true);
    });

    it("Should blacklist addresses", async function () {
      await secureToken.blacklistAddress(user1.address, true);
      expect(await secureToken.blacklistedAddresses(user1.address)).to.be.true;
      
      await expect(secureToken.blacklistAddress(user1.address, true))
        .to.emit(secureToken, "AddressBlacklisted")
        .withArgs(user1.address, true);
    });

    it("Should freeze accounts", async function () {
      await secureToken.freezeAccount(user1.address, true);
      expect(await secureToken.frozenAccounts(user1.address)).to.be.true;
      
      await expect(secureToken.freezeAccount(user1.address, true))
        .to.emit(secureToken, "AccountFrozen")
        .withArgs(user1.address, true);
    });
  });

  describe("Transaction Limits", function () {
    it("Should allow admin to update transaction limits", async function () {
      const newLimit = ethers.utils.parseEther("500000");
      await secureToken.setMaxTransactionAmount(newLimit);
      
      expect(await secureToken.maxTransactionAmount()).to.equal(newLimit);
      
      await expect(secureToken.setMaxTransactionAmount(newLimit))
        .to.emit(secureToken, "TransactionLimitUpdated");
    });

    it("Should allow admin to update daily transfer limits", async function () {
      const newLimit = ethers.utils.parseEther("20000000");
      await secureToken.setMaxDailyTransfer(newLimit);
      
      expect(await secureToken.maxDailyTransfer()).to.equal(newLimit);
      
      await expect(secureToken.setMaxDailyTransfer(newLimit))
        .to.emit(secureToken, "DailyTransferLimitUpdated");
    });

    it("Should prevent non-admin from updating limits", async function () {
      await expect(
        secureToken.connect(user1).setMaxTransactionAmount(ethers.utils.parseEther("1000"))
      ).to.be.revertedWith("AccessControl: account");
    });
  });

  describe("Emergency Functions", function () {
    it("Should allow admin to pause for emergency", async function () {
      await secureToken.emergencyPause("Security incident");
      expect(await secureToken.paused()).to.be.true;
      
      await expect(secureToken.emergencyPause("Security incident"))
        .to.emit(secureToken, "EmergencyPause");
    });

    it("Should allow admin to unpause", async function () {
      await secureToken.emergencyPause("Security incident");
      await secureToken.emergencyUnpause("Issue resolved");
      expect(await secureToken.paused()).to.be.false;
      
      await expect(secureToken.emergencyUnpause("Issue resolved"))
        .to.emit(secureToken, "EmergencyUnpause");
    });
  });

  describe("Compliance Checks", function () {
    it("Should handle whitelisted transfers", async function () {
      await secureToken.whitelistAddress(user1.address, true);
      await secureToken.whitelistAddress(user2.address, true);
      // Set global whitelist requirement
      await secureToken.whitelistAddress(constants.AddressZero, true);
      
      await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
    });

    it("Should handle blacklist compliance", async function () {
      await secureToken.blacklistAddress(user1.address, true);
      
      await expect(
        secureToken.transfer(user1.address, ethers.utils.parseEther("1000"))
      ).to.be.revertedWith("BlacklistedAddress");
    });
  });

  describe("Event Emission", function () {
    it("Should emit all relevant events", async function () {
      await expect(secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("1000")))
        .to.emit(secureToken, "TokenMinted");
      
      await expect(secureToken.burn(ethers.utils.parseEther("500")))
        .to.emit(secureToken, "TokenBurned");
      
      await expect(secureToken.freezeAccount(user1.address, true))
        .to.emit(secureToken, "AccountFrozen");
      
      await expect(secureToken.emergencyPause("Test"))
        .to.emit(secureToken, "EmergencyPause");
    });
  });

  describe("Gas Optimization", function () {
    it("Should handle batch operations efficiently", async function () {
      const tx = await secureToken.transfer(user1.address, ethers.utils.parseEther("1000"));
      const receipt = await tx.wait();
      
      expect(receipt.gasUsed).to.be.lessThan(100000);
    });

    it("Should minimize gas for minting", async function () {
      const tx = await secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("100"));
      const receipt = await tx.wait();
      
      expect(receipt.gasUsed).to.be.lessThan(80000);
    });
  });

  describe("Edge Cases", function () {
    it("Should handle zero transfers", async function () {
      await expect(
        secureToken.transfer(user1.address, 0)
      ).to.be.revertedWith("ERC20: transfer to the zero address");
    });

    it("Should handle insufficient balance", async function () {
      await expect(
        secureToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("100000"))
      ).to.be.revertedWith("ERC20: transfer amount exceeds balance");
    });

    it("Should handle cap boundary conditions", async function () {
      const availableToMint = TOKEN_CAP.sub(await secureToken.totalSupply());
      await secureToken.connect(compliance).mint(user1.address, availableToMint);
      
      await expect(
        secureToken.connect(compliance).mint(user1.address, ethers.utils.parseEther("1"))
      ).to.be.revertedWith("ExceedsCap");
    });
  });
});