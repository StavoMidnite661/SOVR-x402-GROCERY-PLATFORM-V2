import { expect } from "chai";
import { ethers } from "hardhat";
import { SignerWithAddress } from "@nomiclabs/hardhat-ethers/signers";
import { Contract } from "ethers";

describe("TrustFiduciary", function () {
  let trustFiduciary: Contract;
  let sovrToken: Contract;
  let owner: SignerWithAddress;
  let admin: SignerWithAddress;
  let fiduciary: SignerWithAddress;
  let treasury: SignerWithAddress;
  let conditionsValidator: SignerWithAddress;
  let payer: SignerWithAddress;
  let payee: SignerWithAddress;
  let recipient1: SignerWithAddress;
  let recipient2: SignerWithAddress;

  const escrowId = ethers.utils.formatBytes32String("escrow-1");
  const conditionsHash = ethers.utils.keccak256(ethers.utils.toUtf8Bytes("release-conditions"));

  beforeEach(async function () {
    // Get signers
    [owner, admin, fiduciary, treasury, conditionsValidator, payer, payee, recipient1, recipient2] = 
      await ethers.getSigners();

    // Deploy SOVR token for testing
    const SOVRToken = await ethers.getContractFactory("SOVRToken");
    sovrToken = await SOVRToken.connect(owner).deploy(
      "SOVR Token",
      "SOVR",
      ethers.utils.parseEther("1000000"),
      ethers.utils.parseEther("10000000"),
      86400
    );
    await sovrToken.deployed();

    // Deploy TrustFiduciary
    const TrustFiduciary = await ethers.getContractFactory("TrustFiduciary");
    trustFiduciary = await TrustFiduciary.connect(owner).deploy();
    await trustFiduciary.deployed();

    // Set up roles
    await trustFiduciary.connect(owner).grantRole(
      ethers.utils.keccak256(ethers.utils.toUtf8Bytes("FIDUCIARY_ROLE")),
      fiduciary.address
    );
    await trustFiduciary.connect(owner).grantRole(
      ethers.utils.keccak256(ethers.utils.toUtf8Bytes("TREASURY_ROLE")),
      treasury.address
    );
    await trustFiduciary.connect(owner).grantRole(
      ethers.utils.keccak256(ethers.utils.toUtf8Bytes("CONDITIONS_VALIDATOR_ROLE")),
      conditionsValidator.address
    );

    // Add supported token
    await trustFiduciary.connect(owner).addSupportedToken(sovrToken.address);
    
    // Mint tokens to payer for testing
    await sovrToken.connect(owner).grantRole(
      ethers.utils.keccak256(ethers.utils.toUtf8Bytes("MINTER_ROLE")),
      owner.address
    );
    await sovrToken.connect(owner).mint(payer.address, ethers.utils.parseEther("10000"), "Test mint");
    await sovrToken.connect(owner).mint(treasury.address, ethers.utils.parseEther("5000"), "Treasury initial");
    
    // Approve trust fiduciary to spend tokens
    await sovrToken.connect(payer).approve(trustFiduciary.address, ethers.utils.parseEther("10000"));
    await sovrToken.connect(treasury).approve(trustFiduciary.address, ethers.utils.parseEther("5000"));
  });

  describe("Deployment", function () {
    it("Should deploy with correct initial state", async function () {
      expect(await trustFiduciary.hasRole(
        ethers.constants.HashZero,
        owner.address
      )).to.be.true;

      expect(await trustFiduciary.hasRole(
        ethers.utils.keccak256(ethers.utils.toUtf8Bytes("FIDUCIARY_ROLE")),
        fiduciary.address
      )).to.be.true;
    });

    it("Should have correct emergency withdrawal delay", async function () {
      expect(await trustFiduciary.EMERGENCY_WITHDRAWAL_DELAY()).to.equal(24 * 60 * 60); // 24 hours
    });
  });

  describe("Escrow Management", function () {
    const escrowAmount = ethers.utils.parseEther("1000");
    const releaseTime = Math.floor(Date.now() / 1000) + 86400; // 1 day from now

    it("Should create escrow", async function () {
      await trustFiduciary.connect(payer).createEscrow(
        escrowId,
        payee.address,
        sovrToken.address,
        escrowAmount,
        releaseTime,
        conditionsHash,
        conditionsValidator.address,
        "Test escrow"
      );

      const escrow = await trustFiduciary.getEscrow(escrowId);
      expect(escrow.escrowId).to.equal(escrowId);
      expect(escrow.payer).to.equal(payer.address);
      expect(escrow.payee).to.equal(payee.address);
      expect(escrow.amount).to.equal(escrowAmount);
      expect(escrow.status).to.equal(0); // PENDING
    });

    it("Should prevent duplicate escrow IDs", async function () {
      await trustFiduciary.connect(payer).createEscrow(
        escrowId,
        payee.address,
        sovrToken.address,
        escrowAmount,
        releaseTime,
        conditionsHash,
        conditionsValidator.address,
        "First escrow"
      );

      await expect(
        trustFiduciary.connect(payer).createEscrow(
          escrowId,
          payee.address,
          sovrToken.address,
          escrowAmount,
          releaseTime,
          conditionsHash,
          conditionsValidator.address,
          "Duplicate escrow"
        )
      ).to.be.revertedWith("Trust: Escrow already exists");
    });

    it("Should prevent invalid escrow parameters", async function () {
      await expect(
        trustFiduciary.connect(payer).createEscrow(
          ethers.constants.HashZero, // Invalid ID
          payee.address,
          sovrToken.address,
          escrowAmount,
          releaseTime,
          conditionsHash,
          conditionsValidator.address,
          "Invalid ID"
        )
      ).to.be.revertedWith("Trust: Invalid escrow ID");

      await expect(
        trustFiduciary.connect(payer).createEscrow(
          escrowId,
          ethers.constants.AddressZero, // Invalid payee
          sovrToken.address,
          escrowAmount,
          releaseTime,
          conditionsHash,
          conditionsValidator.address,
          "Invalid payee"
        )
      ).to.be.revertedWith("Trust: Invalid payee");

      await expect(
        trustFiduciary.connect(payer).createEscrow(
          escrowId,
          payee.address,
          sovrToken.address,
          0, // Invalid amount
          releaseTime,
          conditionsHash,
          conditionsValidator.address,
          "Invalid amount"
        )
      ).to.be.revertedWith("Trust: Invalid amount");

      await expect(
        trustFiduciary.connect(payer).createEscrow(
          escrowId,
          payee.address,
          sovrToken.address,
          escrowAmount,
          Math.floor(Date.now() / 1000) - 1000, // Invalid time
          conditionsHash,
          conditionsValidator.address,
          "Invalid time"
        )
      ).to.be.revertedWith("Trust: Invalid release time");
    });

    it("Should transfer tokens to escrow", async function () {
      const initialBalance = await sovrToken.balanceOf(payer.address);
      
      await trustFiduciary.connect(payer).createEscrow(
        escrowId,
        payee.address,
        sovrToken.address,
        escrowAmount,
        releaseTime,
        conditionsHash,
        conditionsValidator.address,
        "Test escrow"
      );

      const finalBalance = await sovrToken.balanceOf(payer.address);
      expect(finalBalance).to.equal(initialBalance.sub(escrowAmount));
      
      const escrowBalance = await sovrToken.balanceOf(trustFiduciary.address);
      expect(escrowBalance).to.equal(escrowAmount);
    });

    it("Should emit EscrowCreated event", async function () {
      await expect(
        trustFiduciary.connect(payer).createEscrow(
          escrowId,
          payee.address,
          sovrToken.address,
          escrowAmount,
          releaseTime,
          conditionsHash,
          conditionsValidator.address,
          "Test escrow"
        )
      )
        .to.emit(trustFiduciary, "EscrowCreated")
        .withArgs(escrowId, payer.address, payee.address, sovrToken.address, escrowAmount);
    });
  });

  describe("Escrow Release", function () {
    const escrowAmount = ethers.utils.parseEther("1000");
    const releaseTime = Math.floor(Date.now() / 1000) + 86400;

    beforeEach(async function () {
      await trustFiduciary.connect(payer).createEscrow(
        escrowId,
        payee.address,
        sovrToken.address,
        escrowAmount,
        releaseTime,
        conditionsHash,
        conditionsValidator.address,
        "Test escrow"
      );
    });

    it("Should allow payer to release escrow", async function () {
      const initialPayeeBalance = await sovrToken.balanceOf(payee.address);
      
      await trustFiduciary.connect(payer).releaseEscrow(
        escrowId,
        ethers.utils.formatBytes32String("conditions-proof"),
        "Conditions met"
      );

      const finalPayeeBalance = await sovrToken.balanceOf(payee.address);
      expect(finalPayeeBalance).to.equal(initialPayeeBalance.add(escrowAmount));

      const escrow = await trustFiduciary.getEscrow(escrowId);
      expect(escrow.status).to.equal(2); // RELEASED
    });

    it("Should allow payee to release escrow", async function () {
      await trustFiduciary.connect(payee).releaseEscrow(
        escrowId,
        ethers.utils.formatBytes32String("conditions-proof"),
        "Payee release"
      );

      const escrow = await trustFiduciary.getEscrow(escrowId);
      expect(escrow.status).to.equal(2); // RELEASED
    });

    it("Should allow fiduciary to release escrow", async function () {
      await trustFiduciary.connect(fiduciary).releaseEscrow(
        escrowId,
        ethers.utils.formatBytes32String("conditions-proof"),
        "Fiduciary release"
      );

      const escrow = await trustFiduciary.getEscrow(escrowId);
      expect(escrow.status).to.equal(2); // RELEASED
    });

    it("Should prevent unauthorized release", async function () {
      await expect(
        trustFiduciary.connect(user1).releaseEscrow(
          escrowId,
          ethers.utils.formatBytes32String("conditions-proof"),
          "Unauthorized release"
        )
      ).to.be.revertedWith("Trust: Unauthorized release");
    });

    it("Should emit EscrowReleased event", async function () {
      await expect(
        trustFiduciary.connect(payer).releaseEscrow(
          escrowId,
          ethers.utils.formatBytes32String("conditions-proof"),
          "Test release"
        )
      )
        .to.emit(trustFiduciary, "EscrowReleased")
        .withArgs(escrowId, payee.address, escrowAmount, "Test release");
    });
  });

  describe("Escrow Cancellation", function () {
    const escrowAmount = ethers.utils.parseEther("1000");
    const releaseTime = Math.floor(Date.now() / 1000) + 86400;

    beforeEach(async function () {
      await trustFiduciary.connect(payer).createEscrow(
        escrowId,
        payee.address,
        sovrToken.address,
        escrowAmount,
        releaseTime,
        conditionsHash,
        conditionsValidator.address,
        "Test escrow"
      );
    });

    it("Should allow payer to cancel escrow", async function () {
      const initialPayerBalance = await sovrToken.balanceOf(payer.address);
      
      await trustFiduciary.connect(payer).cancelEscrow(
        escrowId,
        "Cancelled by payer"
      );

      const finalPayerBalance = await sovrToken.balanceOf(payer.address);
      expect(finalPayerBalance).to.equal(initialPayerBalance.add(escrowAmount));

      const escrow = await trustFiduciary.getEscrow(escrowId);
      expect(escrow.status).to.equal(3); // CANCELLED
    });

    it("Should allow fiduciary to cancel escrow", async function () {
      await trustFiduciary.connect(fiduciary).cancelEscrow(
        escrowId,
        "Cancelled by fiduciary"
      );

      const escrow = await trustFiduciary.getEscrow(escrowId);
      expect(escrow.status).to.equal(3); // CANCELLED
    });

    it("Should prevent payee from cancelling escrow", async function () {
      await expect(
        trustFiduciary.connect(payee).cancelEscrow(
          escrowId,
          "Unauthorized cancellation"
        )
      ).to.be.revertedWith("Trust: Unauthorized cancellation");
    });

    it("Should emit EscrowCancelled event", async function () {
      await expect(
        trustFiduciary.connect(payer).cancelEscrow(
          escrowId,
          "Test cancellation"
        )
      )
        .to.emit(trustFiduciary, "EscrowCancelled")
        .withArgs(escrowId, payer.address, escrowAmount, "Test cancellation");
    });
  });

  describe("Expired Escrow Claim", function () {
    const escrowAmount = ethers.utils.parseEther("1000");
    const pastTime = Math.floor(Date.now() / 1000) - 1000; // 1 second in the past

    it("Should allow payer to claim expired escrow", async function () {
      const expiredId = ethers.utils.formatBytes32String("expired-escrow");
      
      await trustFiduciary.connect(payer).createEscrow(
        expiredId,
        payee.address,
        sovrToken.address,
        escrowAmount,
        pastTime,
        conditionsHash,
        conditionsValidator.address,
        "Expired escrow"
      );

      const initialPayerBalance = await sovrToken.balanceOf(payer.address);
      
      await trustFiduciary.connect(payer).claimExpiredEscrow(expiredId);

      const finalPayerBalance = await sovrToken.balanceOf(payer.address);
      expect(finalPayerBalance).to.equal(initialPayerBalance.add(escrowAmount));

      const escrow = await trustFiduciary.getEscrow(expiredId);
      expect(escrow.status).to.equal(4); // EXPIRED
    });

    it("Should prevent claiming non-expired escrow", async function () {
      const futureTime = Math.floor(Date.now() / 1000) + 86400;
      
      await trustFiduciary.connect(payer).createEscrow(
        ethers.utils.formatBytes32String("future-escrow"),
        payee.address,
        sovrToken.address,
        escrowAmount,
        futureTime,
        conditionsHash,
        conditionsValidator.address,
        "Future escrow"
      );

      await expect(
        trustFiduciary.connect(payer).claimExpiredEscrow(
          ethers.utils.formatBytes32String("future-escrow")
        )
      ).to.be.revertedWith("Trust: Escrow not expired");
    });
  });

  describe("Fee Distribution", function () {
    const feeAmount = ethers.utils.parseEther("100");

    it("Should add fee recipients", async function () {
      await trustFiduciary.connect(owner).addFeeRecipient(
        0, // PLATFORM_FEE
        recipient1.address,
        5000, // 50%
        ethers.utils.parseEther("10")
      );

      const recipients = await trustFiduciary.getFeeRecipients(0);
      expect(recipients.length).to.be.greaterThan(0);
      expect(recipients[0].recipient).to.equal(recipient1.address);
    });

    it("Should remove fee recipients", async function () {
      await trustFiduciary.connect(owner).addFeeRecipient(
        0,
        recipient1.address,
        5000,
        0
      );

      await trustFiduciary.connect(owner).removeFeeRecipient(0, recipient1.address);

      const recipients = await trustFiduciary.getFeeRecipients(0);
      // Should be inactive
      expect(recipients[0].active).to.be.false;
    });

    it("Should calculate fee distribution", async function () {
      await trustFiduciary.connect(owner).addFeeRecipient(
        0,
        recipient1.address,
        3000, // 30%
        ethers.utils.parseEther("5")
      );

      await trustFiduciary.connect(owner).addFeeRecipient(
        0,
        recipient2.address,
        2000, // 20%
        ethers.utils.parseEther("3")
      );

      const [amounts, recipients] = await trustFiduciary.calculateFeeDistribution(0, feeAmount);
      
      expect(recipients[0]).to.equal(recipient1.address);
      expect(recipients[1]).to.equal(recipient2.address);
      expect(amounts[0]).to.equal(ethers.utils.parseEther("35")); // 30% of 100 + 5 fixed
      expect(amounts[1]).to.equal(ethers.utils.parseEther("23")); // 20% of 100 + 3 fixed
    });
  });

  describe("Treasury Management", function () {
    const depositAmount = ethers.utils.parseEther("1000");

    it("Should deposit to treasury", async function () {
      await trustFiduciary.connect(treasury).depositToTreasury(
        sovrToken.address,
        depositAmount,
        "Test deposit"
      );

      const balance = await trustFiduciary.getTreasuryBalance(sovrToken.address);
      expect(balance).to.equal(depositAmount);
    });

    it("Should withdraw from treasury", async function () {
      await trustFiduciary.connect(treasury).depositToTreasury(
        sovrToken.address,
        depositAmount,
        "Initial deposit"
      );

      const withdrawalAmount = ethers.utils.parseEther("500");
      const initialRecipientBalance = await sovrToken.balanceOf(recipient1.address);

      await trustFiduciary.connect(treasury).withdrawFromTreasury(
        sovrToken.address,
        withdrawalAmount,
        recipient1.address,
        "Test withdrawal"
      );

      const finalRecipientBalance = await sovrToken.balanceOf(recipient1.address);
      expect(finalRecipientBalance).to.equal(initialRecipientBalance.add(withdrawalAmount));

      const remainingBalance = await trustFiduciary.getTreasuryBalance(sovrToken.address);
      expect(remainingBalance).to.equal(depositAmount.sub(withdrawalAmount));
    });

    it("Should set withdrawal limits", async function () {
      const limit = ethers.utils.parseEther("5000");
      await trustFiduciary.connect(owner).setWithdrawalLimit(sovrToken.address, limit);
      
      // In a full implementation, we would check that the limit is enforced
      expect(await trustFiduciary.withdrawalLimits(sovrToken.address)).to.equal(limit);
    });
  });

  describe("Circuit Breaker", function () {
    it("Should activate circuit breaker", async function () {
      await trustFiduciary.connect(owner).triggerCircuitBreaker("Emergency situation");
      
      expect(await trustFiduciary.circuitBreakerActive()).to.be.true;
    });

    it("Should prevent operations when circuit breaker active", async function () {
      await trustFiduciary.connect(owner).triggerCircuitBreaker("Emergency");
      
      await expect(
        trustFiduciary.connect(payer).depositToTreasury(
          sovrToken.address,
          ethers.utils.parseEther("100"),
          "Test deposit"
        )
      ).to.be.revertedWith("Pausable: paused");
    });

    it("Should reset circuit breaker", async function () {
      await trustFiduciary.connect(owner).triggerCircuitBreaker("Emergency");
      await trustFiduciary.connect(owner).resetCircuitBreaker();
      
      expect(await trustFiduciary.circuitBreakerActive()).to.be.false;
    });
  });

  describe("Emergency Functions", function () {
    const amount = ethers.utils.parseEther("1000");

    beforeEach(async function () {
      await trustFiduciary.connect(treasury).depositToTreasury(
        sovrToken.address,
        amount,
        "Test deposit"
      );
    });

    it("Should activate emergency mode", async function () {
      await trustFiduciary.connect(owner).activateEmergencyMode(
        owner.address,
        "Emergency activation"
      );
      
      expect(await trustFiduciary.circuitBreakerActive()).to.be.true;
    });

    it("Should allow emergency transfer", async function () {
      await trustFiduciary.connect(owner).activateEmergencyMode(
        owner.address,
        "Emergency"
      );

      const initialBalance = await sovrToken.balanceOf(owner.address);
      
      await trustFiduciary.connect(owner).emergencyTransfer(
        sovrToken.address,
        amount,
        "Emergency transfer"
      );

      const finalBalance = await sovrToken.balanceOf(owner.address);
      expect(finalBalance).to.equal(initialBalance.add(amount));
    });
  });

  describe("Access Control", function () {
    it("Should prevent unauthorized escrow creation", async function () {
      await expect(
        trustFiduciary.connect(user1).createEscrow(
          ethers.utils.formatBytes32String("unauthorized-escrow"),
          payee.address,
          sovrToken.address,
          ethers.utils.parseEther("100"),
          Math.floor(Date.now() / 1000) + 86400,
          conditionsHash,
          conditionsValidator.address,
          "Unauthorized"
        )
      ).to.be.revertedWith("Pausable: paused"); // Should be paused by default
    });

    it("Should handle role management", async function () {
      await trustFiduciary.connect(owner).grantRole(
        ethers.utils.keccak256(ethers.utils.toUtf8Bytes("FIDUCIARY_ROLE")),
        user1.address
      );
      
      expect(await trustFiduciary.hasRole(
        ethers.utils.keccak256(ethers.utils.toUtf8Bytes("FIDUCIARY_ROLE")),
        user1.address
      )).to.be.true;
    });
  });

  describe("Events", function () {
    const escrowAmount = ethers.utils.parseEther("1000");
    const releaseTime = Math.floor(Date.now() / 1000) + 86400;

    it("Should emit all expected events", async function () {
      // EscrowCreated
      await expect(
        trustFiduciary.connect(payer).createEscrow(
          escrowId,
          payee.address,
          sovrToken.address,
          escrowAmount,
          releaseTime,
          conditionsHash,
          conditionsValidator.address,
          "Test escrow"
        )
      ).to.emit(trustFiduciary, "EscrowCreated");

      // TreasuryDeposit
      await expect(
        trustFiduciary.connect(treasury).depositToTreasury(
          sovrToken.address,
          escrowAmount,
          "Test deposit"
        )
      ).to.emit(trustFiduciary, "TreasuryDeposit");
    });
  });
});
