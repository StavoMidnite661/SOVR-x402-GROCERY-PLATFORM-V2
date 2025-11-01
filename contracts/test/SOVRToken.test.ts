import { expect } from "chai";
import { ethers } from "hardhat";
import { SignerWithAddress } from "@nomiclabs/hardhat-ethers/signers";
import { Contract } from "ethers";

describe("SOVRToken", function () {
  let sovrToken: Contract;
  let complianceValidator: Contract;
  let owner: SignerWithAddress;
  let admin: SignerWithAddress;
  let minter: SignerWithAddress;
  let burner: SignerWithAddress;
  let pauser: SignerWithAddress;
  let user1: SignerWithAddress;
  let user2: SignerWithAddress;

  beforeEach(async function () {
    // Get signers
    [owner, admin, minter, burner, pauser, user1, user2] = await ethers.getSigners();

    // Deploy ComplianceValidator first
    const ComplianceValidator = await ethers.getContractFactory("ComplianceValidator");
    complianceValidator = await ComplianceValidator.connect(admin).deploy();
    await complianceValidator.deployed();

    // Deploy SOVRToken
    const SOVRToken = await ethers.getContractFactory("SOVRToken");
    sovrToken = await SOVRToken.connect(owner).deploy(
      "SOVR Token",
      "SOVR",
      ethers.utils.parseEther("1000000"), // 1M initial supply
      ethers.utils.parseEther("10000000"), // 10M supply cap
      86400 // 1 day epoch duration
    );
    await sovrToken.deployed();

    // Set up roles
    await sovrToken.connect(owner).grantRole(
      ethers.utils.keccak256(ethers.utils.toUtf8Bytes("MINTER_ROLE")),
      minter.address
    );
    await sovrToken.connect(owner).grantRole(
      ethers.utils.keccak256(ethers.utils.toUtf8Bytes("BURNER_ROLE")),
      burner.address
    );
    await sovrToken.connect(owner).grantRole(
      ethers.utils.keccak256(ethers.utils.toUtf8Bytes("PAUSER_ROLE")),
      pauser.address
    );
    await sovrToken.connect(owner).grantRole(
      ethers.utils.keccak256(ethers.utils.toUtf8Bytes("COMPLIANCE_ROLE")),
      admin.address
    );
  });

  describe("Deployment", function () {
    it("Should deploy with correct initial supply", async function () {
      expect(await sovrToken.totalSupply()).to.equal(ethers.utils.parseEther("1000000"));
    });

    it("Should have correct name and symbol", async function () {
      expect(await sovrToken.name()).to.equal("SOVR Token");
      expect(await sovrToken.symbol()).to.equal("SOVR");
    });

    it("Should set correct roles", async function () {
      expect(await sovrToken.hasRole(
        ethers.constants.HashZero,
        owner.address
      )).to.be.true;

      expect(await sovrToken.hasRole(
        ethers.utils.keccak256(ethers.utils.toUtf8Bytes("MINTER_ROLE")),
        minter.address
      )).to.be.true;
    });

    it("Should set correct supply cap", async function () {
      expect(await sovrToken.totalSupplyCap()).to.equal(ethers.utils.parseEther("10000000"));
    });
  });

  describe("Minting", function () {
    const mintAmount = ethers.utils.parseEther("1000");

    it("Should allow minter to mint", async function () {
      const initialBalance = await sovrToken.balanceOf(user1.address);
      await sovrToken.connect(minter).mint(user1.address, mintAmount, "Test mint");
      const finalBalance = await sovrToken.balanceOf(user1.address);

      expect(finalBalance.sub(initialBalance)).to.equal(mintAmount);
      expect(await sovrToken.totalSupply()).to.equal(ethers.utils.parseEther("1000000").add(mintAmount));
    });

    it("Should reject minting from non-minter", async function () {
      await expect(
        sovrToken.connect(user1).mint(user2.address, mintAmount, "Unauthorized mint")
      ).to.be.revertedWith("AccessControl:");
    });

    it("Should reject minting above supply cap", async function () {
      const maxMint = ethers.utils.parseEther("9000000"); // 9M tokens
      await expect(
        sovrToken.connect(minter).mint(user1.address, maxMint, "Exceeds cap")
      ).to.be.revertedWith("SOVR: Exceeds supply cap");
    });

    it("Should emit Mint event", async function () {
      await expect(
        sovrToken.connect(minter).mint(user1.address, mintAmount, "Test mint")
      )
        .to.emit(sovrToken, "Mint")
        .withArgs(user1.address, mintAmount, "Test mint");
    });

    it("Should support batch minting", async function () {
      const recipients = [user1.address, user2.address];
      const amounts = [ethers.utils.parseEther("500"), ethers.utils.parseEther("700")];

      await sovrToken.connect(minter).batchMint(recipients, amounts, "Batch mint");

      expect(await sovrToken.balanceOf(user1.address)).to.equal(ethers.utils.parseEther("500"));
      expect(await sovrToken.balanceOf(user2.address)).to.equal(ethers.utils.parseEther("700"));
    });
  });

  describe("Burning", function () {
    const initialMint = ethers.utils.parseEther("2000");

    beforeEach(async function () {
      await sovrToken.connect(minter).mint(user1.address, initialMint, "Initial mint for testing");
    });

    it("Should allow account to burn own tokens", async function () {
      const burnAmount = ethers.utils.parseEther("500");
      const initialSupply = await sovrToken.totalSupply();
      const initialBalance = await sovrToken.balanceOf(user1.address);

      await sovrToken.connect(user1).burn(burnAmount, "User burn");

      expect(await sovrToken.balanceOf(user1.address)).to.equal(initialBalance.sub(burnAmount));
      expect(await sovrToken.totalSupply()).to.equal(initialSupply.sub(burnAmount));
    });

    it("Should allow burner role to burn from any account", async function () {
      const burnAmount = ethers.utils.parseEther("500");
      const initialBalance = await sovrToken.balanceOf(user1.address);

      await sovrToken.connect(burner).burnFrom(user1.address, burnAmount, "Forced burn");

      expect(await sovrToken.balanceOf(user1.address)).to.equal(initialBalance.sub(burnAmount));
    });

    it("Should reject burning above burn budget", async function () {
      // This test would require setting a very low burn budget
      await sovrToken.connect(owner).updateBurnBudget(
        await sovrToken.currentEpoch(),
        ethers.utils.parseEther("100") // Very low budget
      );

      await expect(
        sovrToken.connect(user1).burn(ethers.utils.parseEther("200"), "Exceeds budget")
      ).to.be.revertedWith("SOVR: Exceeds burn budget");
    });

    it("Should emit Burn event", async function () {
      const burnAmount = ethers.utils.parseEther("500");

      await expect(
        sovrToken.connect(user1).burn(burnAmount, "Test burn")
      )
        .to.emit(sovrToken, "Burn")
        .withArgs(user1.address, burnAmount, "Test burn");
    });

    it("Should support batch burning", async function () {
      const accounts = [user1.address, user2.address];
      const amounts = [ethers.utils.parseEther("300"), ethers.utils.parseEther("400")];

      // Mint to user2 first
      await sovrToken.connect(minter).mint(user2.address, ethers.utils.parseEther("1000"), "Mint for batch burn");

      await sovrToken.connect(burner).batchBurn(accounts, amounts, "Batch burn");

      expect(await sovrToken.balanceOf(user1.address)).to.equal(initialMint.sub(ethers.utils.parseEther("300")));
      expect(await sovrToken.balanceOf(user2.address)).to.equal(ethers.utils.parseEther("1000").sub(ethers.utils.parseEther("400")));
    });
  });

  describe("Transfers", function () {
    const transferAmount = ethers.utils.parseEther("100");

    beforeEach(async function () {
      await sovrToken.connect(minter).mint(user1.address, ethers.utils.parseEther("1000"), "Initial mint");
    });

    it("Should allow regular transfer", async function () {
      const initialBalance1 = await sovrToken.balanceOf(user1.address);
      const initialBalance2 = await sovrToken.balanceOf(user2.address);

      await sovrToken.connect(user1).transfer(user2.address, transferAmount);

      expect(await sovrToken.balanceOf(user1.address)).to.equal(initialBalance1.sub(transferAmount));
      expect(await sovrToken.balanceOf(user2.address)).to.equal(initialBalance2.add(transferAmount));
    });

    it("Should allow transfer with compliance", async function () {
      const idempotencyKey = ethers.utils.formatBytes32String("test-key");
      
      await expect(
        sovrToken.connect(user1).transferWithCompliance(
          user2.address,
          transferAmount,
          idempotencyKey,
          "0x"
        )
      ).to.emit(sovrToken, "TransferWithCompliance");
    });

    it("Should prevent duplicate idempotency keys", async function () {
      const idempotencyKey = ethers.utils.formatBytes32String("duplicate-key");

      await sovrToken.connect(user1).transferWithCompliance(
        user2.address,
        transferAmount,
        idempotencyKey,
        "0x"
      );

      await expect(
        sovrToken.connect(user1).transferWithCompliance(
          user2.address,
          transferAmount,
          idempotencyKey,
          "0x"
        )
      ).to.be.revertedWith("SOVR: Duplicate idempotency key");
    });
  });

  describe("Pausing", function () {
    it("Should allow pauser to pause", async function () {
      await sovrToken.connect(pauser).pause("Emergency pause");
      expect(await sovrToken.paused()).to.be.true;
    });

    it("Should prevent transfers when paused", async function () {
      await sovrToken.connect(pauser).pause("Emergency pause");
      
      await expect(
        sovrToken.connect(user1).transfer(user2.address, ethers.utils.parseEther("100"))
      ).to.be.revertedWith("Pausable: paused");
    });

    it("Should allow unpause", async function () {
      await sovrToken.connect(pauser).pause("Emergency pause");
      await sovrToken.connect(pauser).unpause("Resume operations");
      
      expect(await sovrToken.paused()).to.be.false;
    });
  });

  describe("Supply Management", function () {
    it("Should update supply cap", async function () {
      const newCap = ethers.utils.parseEther("20000000");
      await sovrToken.connect(owner).updateSupplyCap(newCap);
      
      expect(await sovrToken.totalSupplyCap()).to.equal(newCap);
    });

    it("Should update burn budget", async function () {
      const epochId = await sovrToken.currentEpoch();
      const newBudget = ethers.utils.parseEther("5000000");
      
      await sovrToken.connect(owner).updateBurnBudget(epochId, newBudget);
      
      expect(await sovrToken.getBurnBudgetForEpoch(epochId)).to.equal(newBudget);
    });

    it("Should update epoch and reset burn budget", async function () {
      // Fast forward time
      await ethers.provider.send("evm_increaseTime", [86401]); // 1 day + 1 second
      await ethers.provider.send("evm_mine", []);
      
      const initialEpoch = await sovrToken.currentEpoch();
      await sovrToken.updateEpoch();
      
      expect(await sovrToken.currentEpoch()).to.equal(initialEpoch.add(1));
    });
  });

  describe("Compliance Features", function () {
    beforeEach(async function () {
      await sovrToken.connect(minter).mint(user1.address, ethers.utils.parseEther("1000"), "Test mint");
    });

    it("Should set transfer restrictions", async function () {
      const restrictions = 1; // Full restriction flag
      await sovrToken.connect(owner).setTransferRestrictions(user1.address, restrictions);
      
      expect(await sovrToken.getTransferRestrictions(user1.address)).to.equal(restrictions);
    });

    it("Should manage compliance validators", async function () {
      const validator = admin.address;
      await sovrToken.connect(owner).addComplianceValidator(validator);
      
      // In a full implementation, we would test compliance checking
      const validators = await sovrToken.getComplianceValidators();
      expect(validators).to.include(validator);
    });
  });

  describe("Access Control", function () {
    it("Should grant and revoke roles", async function () {
      const newRole = ethers.utils.keccak256(ethers.utils.toUtf8Bytes("NEW_ROLE"));
      
      await sovrToken.connect(owner).grantRole(newRole, user1.address);
      expect(await sovrToken.hasRole(newRole, user1.address)).to.be.true;
      
      await sovrToken.connect(owner).revokeRole(newRole, user1.address);
      expect(await sovrToken.hasRole(newRole, user1.address)).to.be.false;
    });

    it("Should prevent unauthorized role operations", async function () {
      const newRole = ethers.utils.keccak256(ethers.utils.toUtf8Bytes("UNAUTHORIZED_ROLE"));
      
      await expect(
        sovrToken.connect(user1).grantRole(newRole, user2.address)
      ).to.be.revertedWith("AccessControl:");
    });
  });

  describe("Events", function () {
    it("Should emit all expected events", async function () {
      const mintAmount = ethers.utils.parseEther("1000");
      const burnAmount = ethers.utils.parseEther("500");
      
      // Mint event
      await expect(
        sovrToken.connect(minter).mint(user1.address, mintAmount, "Test mint")
      ).to.emit(sovrToken, "Mint");
      
      // Transfer event
      await expect(
        sovrToken.connect(user1).transfer(user2.address, burnAmount)
      ).to.emit(sovrToken, "Transfer");
      
      // Burn event
      await expect(
        sovrToken.connect(user1).burn(burnAmount, "Test burn")
      ).to.emit(sovrToken, "Burn");
    });
  });

  describe("Edge Cases", function () {
    it("Should handle zero amount operations", async function () {
      await expect(
        sovrToken.connect(minter).mint(user1.address, 0, "Zero mint")
      ).to.be.revertedWith("SOVR: Cannot mint zero amount");
      
      await expect(
        sovrToken.connect(user1).burn(0, "Zero burn")
      ).to.be.revertedWith("SOVR: Cannot burn zero amount");
    });

    it("Should prevent minting to zero address", async function () {
      await expect(
        sovrToken.connect(minter).mint(
          ethers.constants.AddressZero,
          ethers.utils.parseEther("1000"),
          "Zero address mint"
        )
      ).to.be.revertedWith("SOVR: Cannot mint to zero address");
    });

    it("Should prevent burning below minimum supply", async function () {
      const minSupply = ethers.utils.parseEther("1000000");
      const totalSupply = await sovrToken.totalSupply();
      
      if (totalSupply.gt(minSupply)) {
        await expect(
          sovrToken.connect(user1).burn(totalSupply.sub(minSupply).add(1), "Below minimum")
        ).to.be.revertedWith("SOVR: Cannot burn below minimum supply");
      }
    });
  });
});
