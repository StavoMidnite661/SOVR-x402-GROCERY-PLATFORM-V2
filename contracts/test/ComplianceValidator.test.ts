import { expect } from "chai";
import { ethers } from "hardhat";
import { SignerWithAddress } from "@nomiclabs/hardhat-ethers/signers";
import { Contract } from "ethers";

describe("ComplianceValidator", function () {
  let complianceValidator: Contract;
  let owner: SignerWithAddress;
  let admin: SignerWithAddress;
  let validator: SignerWithAddress;
  let user1: SignerWithAddress;
  let user2: SignerWithAddress;

  beforeEach(async function () {
    // Get signers
    [owner, admin, validator, user1, user2] = await ethers.getSigners();

    // Deploy ComplianceValidator
    const ComplianceValidator = await ethers.getContractFactory("ComplianceValidator");
    complianceValidator = await ComplianceValidator.connect(owner).deploy();
    await complianceValidator.deployed();

    // Set up roles
    await complianceValidator.connect(owner).grantRole(
      ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ADMIN_ROLE")),
      admin.address
    );
    await complianceValidator.connect(owner).grantRole(
      ethers.utils.keccak256(ethers.utils.toUtf8Bytes("VALIDATOR_ROLE")),
      validator.address
    );
  });

  describe("Deployment", function () {
    it("Should deploy with correct initial state", async function () {
      expect(await complianceValidator.ruleEnabled(0)).to.be.true; // TRAVEL_RULE
      expect(await complianceValidator.ruleEnabled(1)).to.be.true; // SANCTIONS
      expect(await complianceValidator.ruleEnabled(2)).to.be.true; // AML_KYC
      expect(await complianceValidator.ruleEnabled(3)).to.be.true; // MARKET_ABUSE
      expect(await complianceValidator.ruleEnabled(4)).to.be.true; // CUSTODY_WHITELIST
    });

    it("Should have correct Travel Rule threshold", async function () {
      expect(await complianceValidator.TRAVEL_RULE_THRESHOLD()).to.equal(
        ethers.utils.parseEther("3000")
      );
    });
  });

  describe("Travel Rule Compliance", function () {
    const amount = ethers.utils.parseEther("5000"); // Above 3K threshold

    it("Should require Travel Rule data for large transfers", async function () {
      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        amount,
        "0x" // No context data
      );

      expect(result.status).to.equal(2); // PENDING_DATA
    });

    it("Should approve transfer with Travel Rule data", async function () {
      const context = ethers.utils.defaultAbiCoder.encode(
        ["string"],
        ["TravelRuleData123"]
      );

      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        amount,
        context
      );

      expect(result.status).to.equal(0); // APPROVED
    });

    it("Should approve small transfers without Travel Rule", async function () {
      const smallAmount = ethers.utils.parseEther("2000"); // Below 3K threshold
      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        smallAmount,
        "0x"
      );

      expect(result.status).to.equal(0); // APPROVED
    });
  });

  describe("Sanctions Screening", function () {
    it("Should detect sanctioned addresses", async function () {
      // Set sanctions flag
      await complianceValidator.connect(validator).setSanctionsFlag(user1.address, 1); // 0x01 = sanctioned

      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        ethers.utils.parseEther("1000"),
        "0x"
      );

      expect(result.status).to.equal(1); // REJECTED
      expect(result.reason).to.include("sanctioned");
    });

    it("Should detect watchlist addresses", async function () {
      await complianceValidator.connect(validator).setSanctionsFlag(user1.address, 2); // 0x02 = watchlist

      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        ethers.utils.parseEther("1000"),
        "0x"
      );

      expect(result.status).to.equal(2); // NEEDS_REVIEW
      expect(result.reason).to.include("watchlist");
    });

    it("Should get sanctions status", async function () {
      await complianceValidator.connect(validator).setSanctionsFlag(user1.address, 1);

      const [isSanctioned, isWatchlist] = await complianceValidator.getSanctionsStatus(user1.address);
      expect(isSanctioned).to.be.true;
      expect(isWatchlist).to.be.false;
    });
  });

  describe("AML/KYC Checks", function () {
    it("Should detect high risk addresses", async function () {
      await complianceValidator.connect(validator).setRiskScore(user1.address, 200);

      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        ethers.utils.parseEther("1000"),
        "0x"
      );

      expect(result.status).to.equal(1); // REJECTED
      expect(result.reason).to.include("High risk");
    });

    it("Should flag medium risk addresses", async function () {
      await complianceValidator.connect(validator).setRiskScore(user1.address, 150);

      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        ethers.utils.parseEther("1000"),
        "0x"
      );

      expect(result.status).to.equal(2); // NEEDS_REVIEW
      expect(result.reason).to.include("Medium risk");
    });

    it("Should approve low risk addresses", async function () {
      await complianceValidator.connect(validator).setRiskScore(user1.address, 50);

      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        ethers.utils.parseEther("1000"),
        "0x"
      );

      expect(result.status).to.equal(0); // APPROVED
    });

    it("Should get risk score", async function () {
      await complianceValidator.connect(validator).setRiskScore(user1.address, 75);
      expect(await complianceValidator.getRiskScore(user1.address)).to.equal(75);
    });
  });

  describe("Rule Management", function () {
    it("Should update rule status", async function () {
      await complianceValidator.connect(admin).updateRuleStatus(0, false); // Disable Travel Rule
      expect(await complianceValidator.getRuleStatus(0)).to.be.false;
    });

    it("Should prevent unauthorized rule updates", async function () {
      await expect(
        complianceValidator.connect(user1).updateRuleStatus(0, false)
      ).to.be.revertedWith("AccessControl:");
    });

    it("Should update validator authorization", async function () {
      const newValidator = user2.address;
      
      await complianceValidator.connect(admin).setValidatorAuthorization(newValidator, true);
      expect(await complianceValidator.isValidatorAuthorized(newValidator)).to.be.true;
      
      await complianceValidator.connect(admin).setValidatorAuthorization(newValidator, false);
      expect(await complianceValidator.isValidatorAuthorized(newValidator)).to.be.false;
    });
  });

  describe("Attestations", function () {
    it("Should submit valid attestation", async function () {
      const attestation = {
        attestationId: ethers.utils.formatBytes32String("attestation-1"),
        ruleType: 0, // TRAVEL_RULE
        status: 0, // APPROVED
        validator: validator.address,
        dataURI: "ipfs://attestation-data",
        signature: "0x"
      };

      // For a real test, we would need to properly sign the attestation
      // This is a simplified test
      await complianceValidator.connect(validator).submitAttestation(attestation);
      
      // Event should be emitted
      expect(await complianceValidator.attestationCount()).to.equal(1);
    });

    it("Should reject unauthorized validator", async function () {
      const attestation = {
        attestationId: ethers.utils.formatBytes32String("attestation-2"),
        ruleType: 0,
        status: 0,
        validator: user1.address, // Not authorized
        dataURI: "ipfs://unauthorized",
        signature: "0x"
      };

      await expect(
        complianceValidator.connect(validator).submitAttestation(attestation)
      ).to.be.revertedWith("Compliance: Unauthorized validator");
    });
  });

  describe("Pausing", function () {
    it("Should allow admin to pause", async function () {
      await complianceValidator.connect(admin).pause("Emergency pause");
      expect(await complianceValidator.paused()).to.be.true;
    });

    it("Should prevent operations when paused", async function () {
      await complianceValidator.connect(admin).pause("Emergency pause");
      
      await expect(
        complianceValidator.checkTransfer(
          user1.address,
          user2.address,
          ethers.utils.parseEther("1000"),
          "0x"
        )
      ).to.be.revertedWith("Pausable: paused");
    });

    it("Should allow unpause", async function () {
      await complianceValidator.connect(admin).pause("Emergency pause");
      await complianceValidator.connect(admin).unpause("Resume operations");
      
      expect(await complianceValidator.paused()).to.be.false;
    });
  });

  describe("Compliance Result Codes", function () {
    let testCases: any[];

    beforeEach(async function () {
      testCases = [
        { from: ethers.constants.AddressZero, to: user2.address, expected: 1 }, // Invalid addresses
        { from: user1.address, to: ethers.constants.AddressZero, expected: 1 }, // Invalid addresses
        { from: user1.address, to: user2.address, expected: 0 }, // Valid transfer
      ];
    });

    it("Should return correct result code for all cases", async function () {
      for (const testCase of testCases) {
        const result = await complianceValidator.checkTransfer(
          testCase.from,
          testCase.to,
          ethers.utils.parseEther("1000"),
          "0x"
        );
        expect(result.status).to.equal(testCase.expected);
      }
    });
  });

  describe("Cross-chain Compliance", function () {
    it("Should handle multi-chain operations", async function () {
      // This would test compliance across different chains
      // In a full implementation, chain IDs would be part of the context
      const context = ethers.utils.defaultAbiCoder.encode(
        ["uint256", "string"],
        [1, "source-chain-data"]
      );

      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        ethers.utils.parseEther("4000"),
        context
      );

      expect(result.status).to.equal(0); // APPROVED
    });
  });

  describe("Market Abuse Detection", function () {
    it("Should implement basic market abuse checks", async function () {
      // In a full implementation, this would test pattern detection
      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        ethers.utils.parseEther("10000"),
        "0x"
      );

      // Current implementation should approve
      expect(result.status).to.equal(0); // APPROVED
    });
  });

  describe("Edge Cases", function () {
    it("Should handle maximum risk scores", async function () {
      await complianceValidator.connect(validator).setRiskScore(user1.address, 255);
      
      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        ethers.utils.parseEther("100"),
        "0x"
      );

      expect(result.status).to.equal(1); // REJECTED for high risk
    });

    it("Should handle zero amount transfers", async function () {
      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        0,
        "0x"
      );

      expect(result.status).to.equal(0); // APPROVED (zero amounts handled by token contract)
    });

    it("Should handle large amounts", async function () {
      const largeAmount = ethers.utils.parseEther("1000000000"); // 1 billion tokens
      
      const result = await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        largeAmount,
        "0x"
      );

      // Should be APPROVED if risk score is low and sanctions check passes
      expect(result.status).to.equal(0);
    });
  });

  describe("Audit Trail", function () {
    it("Should maintain compliance check history", async function () {
      await complianceValidator.checkTransfer(
        user1.address,
        user2.address,
        ethers.utils.parseEther("1000"),
        "0x"
      );

      // In a full implementation, we would check that the check was logged
      expect(await complianceValidator.complianceCheckCount()).to.equal(1);
    });
  });
});
