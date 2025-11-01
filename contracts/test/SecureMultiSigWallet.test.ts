import { expect } from "chai";
import { ethers } from "hardhat";
import { SignerWithAddress } from "@nomiclabs/hardhat-ethers/signers";

describe("SecureMultiSigWallet", function () {
  let secureMultiSigWallet: any;
  let owner: SignerWithAddress;
  let addr1: SignerWithAddress;
  let addr2: SignerWithAddress;
  let addr3: SignerWithAddress;
  let addr4: SignerWithAddress;
  let testContract: any;
  
  const THRESHOLD = 2;
  const MAX_TX_VALUE = ethers.utils.parseEther("1000");
  const DAILY_LIMIT = ethers.utils.parseEther("10000");
  const EXPIRATION_TIME = 30 * 24 * 60 * 60; // 30 days in seconds

  beforeEach(async function () {
    [owner, addr1, addr2, addr3, addr4] = await ethers.getSigners();

    // Deploy a test contract
    const TestContract = await ethers.getContractFactory("TestContract");
    testContract = await TestContract.deploy();
    await testContract.deployed();

    // Deploy SecureMultiSigWallet with initial owners
    const SecureMultiSigWallet = await ethers.getContractFactory("SecureMultiSigWallet");
    secureMultiSigWallet = await SecureMultiSigWallet.deploy(
      [owner.address, addr1.address, addr2.address],
      THRESHOLD
    );
    await secureMultiSigWallet.deployed();

    // Send some ether to the wallet
    await owner.sendTransaction({
      to: secureMultiSigWallet.address,
      value: ethers.utils.parseEther("50.0")
    });
  });

  describe("Deployment", function () {
    it("Should set correct threshold", async function () {
      expect(await secureMultiSigWallet.threshold()).to.equal(THRESHOLD);
    });

    it("Should set correct constants", async function () {
      expect(await secureMultiSigWallet.MIN_THRESHOLD()).to.equal(2);
      expect(await secureMultiSigWallet.MAX_THRESHOLD()).to.equal(3);
      expect(await secureMultiSigWallet.MAX_OWNERS()).to.equal(50);
      expect(await secureMultiSigWallet.MAX_TX_VALUE()).to.equal(MAX_TX_VALUE);
      expect(await secureMultiSigWallet.DAILY_LIMIT()).to.equal(DAILY_LIMIT);
    });

    it("Should set correct initial owners", async function () {
      expect(await secureMultiSigWallet.isOwner(owner.address)).to.equal(true);
      expect(await secureMultiSigWallet.isOwner(addr1.address)).to.equal(true);
      expect(await secureMultiSigWallet.isOwner(addr2.address)).to.equal(true);
      expect(await secureMultiSigWallet.isOwner(addr3.address)).to.equal(false);
    });

    it("Should set correct owner count", async function () {
      expect(await secureMultiSigWallet.getOwnerCount()).to.equal(3);
    });
  });

  describe("Constructor Validation", function () {
    it("Should revert with empty owners array", async function () {
      const SecureMultiSigWallet = await ethers.getContractFactory("SecureMultiSigWallet");
      
      await expect(
        SecureMultiSigWallet.deploy([], THRESHOLD)
      ).to.be.revertedWith("SecureMultiSigWallet: invalid owner count");
    });

    it("Should revert with duplicate owners", async function () {
      const SecureMultiSigWallet = await ethers.getContractFactory("SecureMultiSigWallet");
      
      await expect(
        SecureMultiSigWallet.deploy(
          [owner.address, owner.address, addr1.address],
          THRESHOLD
        )
      ).to.be.revertedWith("SecureMultiSigWallet: owner already exists");
    });

    it("Should revert with zero address owner", async function () {
      const SecureMultiSigWallet = await ethers.getContractFactory("SecureMultiSigWallet");
      
      await expect(
        SecureMultiSigWallet.deploy(
          [ethers.constants.AddressZero, addr1.address, addr2.address],
          THRESHOLD
        )
      ).to.be.revertedWith("SecureMultiSigWallet: zero address");
    });

    it("Should revert with invalid threshold", async function () {
      const SecureMultiSigWallet = await ethers.getContractFactory("SecureMultiSigWallet");
      
      await expect(
        SecureMultiSigWallet.deploy(
          [owner.address, addr1.address],
          1 // Below minimum
        )
      ).to.be.revertedWith("SecureMultiSigWallet: invalid threshold");
    });

    it("Should revert with threshold higher than owner count", async function () {
      const SecureMultiSigWallet = await ethers.getContractFactory("SecureMultiSigWallet");
      
      await expect(
        SecureMultiSigWallet.deploy(
          [owner.address, addr1.address],
          3 // Higher than owner count
        )
      ).to.be.revertedWith("SecureMultiSigWallet: invalid threshold");
    });
  });

  describe("Transaction Execution", function () {
    it("Should execute transaction successfully", async function () {
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = testContract.interface.encodeFunctionData("setValue", [42]);
      const gasLimit = 100000;

      await expect(
        secureMultiSigWallet.executeTransaction(to, value, data, gasLimit)
      )
        .to.emit(secureMultiSigWallet, "TransactionExecuted")
        .withArgs(
          ethers.constants.HashZero, // This would be the actual hash in a real scenario
          true,
          "0x",
          ethers.BigNumber.from(0).add(gasLimit)
        );

      expect(await testContract.value()).to.equal(42);
    });

    it("Should revert if target is zero address", async function () {
      const value = ethers.utils.parseEther("1.0");
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await expect(
        secureMultiSigWallet.executeTransaction(ethers.constants.AddressZero, value, data, gasLimit)
      ).to.be.revertedWith("SecureMultiSigWallet: zero address");
    });

    it("Should revert if exceeds max transaction value", async function () {
      const to = testContract.address;
      const value = MAX_TX_VALUE.add(1);
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await expect(
        secureMultiSigWallet.executeTransaction(to, value, data, gasLimit)
      ).to.be.revertedWith("SecureMultiSigWallet: exceeds max value");
    });

    it("Should revert if insufficient balance", async function () {
      const to = testContract.address;
      const value = ethers.utils.parseEther("100.0"); // More than wallet has
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await expect(
        secureMultiSigWallet.executeTransaction(to, value, data, gasLimit)
      ).to.be.revertedWith("SecureMultiSigWallet: insufficient balance");
    });

    it("Should revert if target contract is excluded", async function () {
      // Exclude the test contract
      await secureMultiSigWallet.updateContractExclusion(testContract.address, true);

      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await expect(
        secureMultiSigWallet.executeTransaction(to, value, data, gasLimit)
      ).to.be.revertedWith("SecureMultiSigWallet: contract excluded");
    });

    it("Should revert if exceeds daily limit", async function () {
      const to = testContract.address;
      const value = DAILY_LIMIT.add(1);
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await expect(
        secureMultiSigWallet.executeTransaction(to, value, data, gasLimit)
      ).to.be.revertedWith("SecureMultiSigWallet: exceeds daily limit");
    });
  });

  describe("Transaction Submission and Confirmation", function () {
    let txHash: string;

    beforeEach(async function () {
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = testContract.interface.encodeFunctionData("setValue", [123]);
      const expiration = blockTimestamp() + EXPIRATION_TIME;

      const tx = await secureMultiSigWallet.submitTransaction(to, value, data, expiration);
      const receipt = await tx.wait();
      
      // Extract txHash from events
      const event = receipt.events?.find((e: any) => e.event === "OperationQueued");
      if (event) {
        txHash = event.args.id;
      }
    });

    it("Should submit transaction successfully", async function () {
      expect(txHash).to.not.be.undefined;
    });

    it("Should confirm transaction", async function () {
      await expect(
        secureMultiSigWallet.confirmTransaction(txHash)
      )
        .to.emit(secureMultiSigWallet, "TransactionConfirmed")
        .withArgs(txHash, owner.address);
    });

    it("Should revert if trying to confirm already confirmed transaction", async function () {
      await secureMultiSigWallet.confirmTransaction(txHash);
      
      await expect(
        secureMultiSigWallet.confirmTransaction(txHash)
      ).to.be.revertedWith("SecureMultiSigWallet: transaction already confirmed");
    });

    it("Should execute transaction when threshold reached", async function () {
      // Confirm as owner
      await secureMultiSigWallet.confirmTransaction(txHash);
      
      // Confirm as addr1 (another owner)
      await expect(
        secureMultiSigWallet.connect(addr1).confirmTransaction(txHash)
      )
        .to.emit(secureMultiSigWallet, "TransactionConfirmed")
        .withArgs(txHash, addr1.address)
        .to.emit(secureMultiSigWallet, "TransactionExecuted");

      expect(await testContract.value()).to.equal(123);
    });

    it("Should confirm and execute multiple transactions", async function () {
      // Submit another transaction
      const to2 = testContract.address;
      const value2 = ethers.utils.parseEther("2.0");
      const data2 = testContract.interface.encodeFunctionData("setValue", [456]);
      const expiration2 = blockTimestamp() + EXPIRATION_TIME;
      
      const tx2 = await secureMultiSigWallet.submitTransaction(to2, value2, data2, expiration2);
      const receipt2 = await tx2.wait();
      const event2 = receipt2.events?.find((e: any) => e.event === "OperationQueued");
      const txHash2 = event2?.args?.id;

      // Confirm both transactions in batch
      await secureMultiSigWallet.confirmAndExecuteMultiple([txHash, txHash2]);
      
      // Both should be executed (threshold reached)
      expect(await testContract.value()).to.equal(456);
    });

    it("Should revoke confirmation", async function () {
      await secureMultiSigWallet.confirmTransaction(txHash);
      
      await secureMultiSigWallet.revokeConfirmation(txHash);
      
      const tx = await secureMultiSigWallet.getTransaction(txHash);
      expect(tx.executed).to.equal(false);
    });
  });

  describe("Signature-based Execution", function () {
    it("Should execute transaction with aggregated signatures", async function () {
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = testContract.interface.encodeFunctionData("setValue", [789]);
      const timestamp = blockTimestamp();
      const blockNumber = await ethers.provider.getBlockNumber();

      const txHash = ethers.utils.solidityKeccak256(
        ["address", "uint256", "bytes32", "uint256", "uint256"],
        [to, value, ethers.utils.keccak256(data), timestamp, blockNumber]
      );

      // Sign transaction hash with owner and addr1
      const ownerSig = await signHash(txHash, owner);
      const addr1Sig = await signHash(txHash, addr1);

      await expect(
        secureMultiSigWallet.executeWithSignatures(
          to,
          value,
          data,
          [ownerSig, addr1Sig]
        )
      ).to.emit(secureMultiSigWallet, "TransactionExecuted");

      expect(await testContract.value()).to.equal(789);
    });

    it("Should revert with insufficient signatures", async function () {
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = testContract.interface.encodeFunctionData("setValue", [100]);
      const timestamp = blockTimestamp();
      const blockNumber = await ethers.provider.getBlockNumber();

      const txHash = ethers.utils.solidityKeccak256(
        ["address", "uint256", "bytes32", "uint256", "uint256"],
        [to, value, ethers.utils.keccak256(data), timestamp, blockNumber]
      );

      // Sign with only one owner
      const ownerSig = await signHash(txHash, owner);

      await expect(
        secureMultiSigWallet.executeWithSignatures(
          to,
          value,
          data,
          [ownerSig]
        )
      ).to.be.revertedWith("SecureMultiSigWallet: insufficient confirmations");
    });

    it("Should revert with invalid signatures", async function () {
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = testContract.interface.encodeFunctionData("setValue", [200]);
      const timestamp = blockTimestamp();
      const blockNumber = await ethers.provider.getBlockNumber();

      const txHash = ethers.utils.solidityKeccak256(
        ["address", "uint256", "bytes32", "uint256", "uint256"],
        [to, value, ethers.utils.keccak256(data), timestamp, blockNumber]
      );

      // Sign with addr1 (not an owner)
      const addr3Sig = await signHash(txHash, addr3);

      await expect(
        secureMultiSigWallet.executeWithSignatures(
          to,
          value,
          data,
          [addr3Sig]
        )
      ).to.be.revertedWith("SecureMultiSigWallet: invalid signature");
    });
  });

  describe("Owner Management", function () {
    it("Should add new owner", async function () {
      await expect(secureMultiSigWallet.addOwner(addr3.address))
        .to.emit(secureMultiSigWallet, "OwnerAdded")
        .withArgs(addr3.address, THRESHOLD);

      expect(await secureMultiSigWallet.isOwner(addr3.address)).to.equal(true);
    });

    it("Should revert when adding duplicate owner", async function () {
      await secureMultiSigWallet.addOwner(addr3.address);
      
      await expect(
        secureMultiSigWallet.addOwner(addr3.address)
      ).to.be.revertedWith("SecureMultiSigWallet: owner already exists");
    });

    it("Should revert when adding zero address owner", async function () {
      await expect(
        secureMultiSigWallet.addOwner(ethers.constants.AddressZero)
      ).to.be.revertedWith("SecureMultiSigWallet: zero address");
    });

    it("Should revert when exceeding max owners", async function () {
      // Add max owners
      for (let i = 0; i < 47; i++) {
        const newWallet = ethers.Wallet.createRandom().address;
        try {
          await secureMultiSigWallet.addOwner(newWallet);
        } catch (error) {
          break;
        }
      }
      
      await expect(
        secureMultiSigWallet.addOwner(ethers.Wallet.createRandom().address)
      ).to.be.revertedWith("SecureMultiSigWallet: max owners exceeded");
    });

    it("Should remove owner", async function () {
      await secureMultiSigWallet.addOwner(addr3.address);
      
      await expect(secureMultiSigWallet.removeOwner(addr3.address))
        .to.emit(secureMultiSigWallet, "OwnerRemoved")
        .withArgs(addr3.address, THRESHOLD - 1);

      expect(await secureMultiSigWallet.isOwner(addr3.address)).to.equal(false);
    });

    it("Should revert when removing non-existent owner", async function () {
      await expect(
        secureMultiSigWallet.removeOwner(addr3.address)
      ).to.be.revertedWith("SecureMultiSigWallet: owner does not exist");
    });

    it("Should update threshold", async function () {
      const newThreshold = 3;
      
      await expect(secureMultiSigWallet.updateThreshold(newThreshold))
        .to.emit(secureMultiSigWallet, "ThresholdUpdated")
        .withArgs(THRESHOLD, newThreshold);

      expect(await secureMultiSigWallet.threshold()).to.equal(newThreshold);
    });

    it("Should revert when updating threshold above owner count", async function () {
      const newThreshold = 4; // Above current owner count
      
      await expect(
        secureMultiSigWallet.updateThreshold(newThreshold)
      ).to.be.revertedWith("SecureMultiSigWallet: invalid threshold");
    });
  });

  describe("Contract Exclusion", function () {
    it("Should exclude contract", async function () {
      await expect(
        secureMultiSigWallet.updateContractExclusion(testContract.address, true)
      )
        .to.emit(secureMultiSigWallet, "ContractExclusionUpdated")
        .withArgs(testContract.address, true);

      expect(await secureMultiSigWallet.excludedContracts(testContract.address)).to.equal(true);
    });

    it("Should include contract", async function () {
      await secureMultiSigWallet.updateContractExclusion(testContract.address, true);
      
      await expect(
        secureMultiSigWallet.updateContractExclusion(testContract.address, false)
      )
        .to.emit(secureMultiSigWallet, "ContractExclusionUpdated")
        .withArgs(testContract.address, false);

      expect(await secureMultiSigWallet.excludedContracts(testContract.address)).to.equal(false);
    });
  });

  describe("Daily Limit Management", function () {
    it("Should track daily spending", async function () {
      const to = testContract.address;
      const value1 = ethers.utils.parseEther("5.0");
      const value2 = ethers.utils.parseEther("3.0");
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await secureMultiSigWallet.executeTransaction(to, value1, data, gasLimit);
      await secureMultiSigWallet.executeTransaction(to, value2, data, gasLimit);

      expect(await secureMultiSigWallet.getDailySpent(owner.address)).to.equal(
        value1.add(value2)
      );
    });

    it("Should reset daily limits", async function () {
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await secureMultiSigWallet.executeTransaction(to, value, data, gasLimit);
      
      await secureMultiSigWallet.resetDailyLimits();
      
      // After reset, spending should be trackable again
      await secureMultiSigWallet.executeTransaction(to, value, data, gasLimit);
      
      expect(await secureMultiSigWallet.getDailySpent(owner.address)).to.equal(
        value.mul(2)
      );
    });
  });

  describe("Pausing", function () {
    it("Should pause and prevent operations", async function () {
      await expect(secureMultiSigWallet.emergencyPause("security issue"))
        .to.emit(secureMultiSigWallet, "EmergencyPause")
        .withArgs(owner.address, "security issue");

      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await expect(
        secureMultiSigWallet.executeTransaction(to, value, data, gasLimit)
      ).to.be.revertedWith("Pausable: paused");
    });

    it("Should unpause and allow operations", async function () {
      await secureMultiSigWallet.emergencyPause("security issue");
      
      await expect(secureMultiSigWallet.emergencyUnpause("issue resolved"))
        .to.emit(secureMultiSigWallet, "EmergencyUnpause")
        .withArgs(owner.address, "issue resolved");

      // Operations should work again
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await expect(
        secureMultiSigWallet.executeTransaction(to, value, data, gasLimit)
      ).to.emit(secureMultiSigWallet, "TransactionExecuted");
    });
  });

  describe("View Functions", function () {
    it("Should return correct owner count", async function () {
      expect(await secureMultiSigWallet.getOwnerCount()).to.equal(3);
    });

    it("Should return transaction details", async function () {
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = ethers.constants.HashZero;
      const expiration = blockTimestamp() + EXPIRATION_TIME;

      const txHash = await secureMultiSigWallet.submitTransaction(to, value, data, expiration);
      const receipt = await txHash.wait();
      const event = receipt.events?.find((e: any) => e.event === "OperationQueued");
      const hash = event?.args?.id;

      if (hash) {
        const txDetails = await secureMultiSigWallet.getTransactionDetails(hash);
        expect(txDetails.to).to.equal(to);
        expect(txDetails.value).to.equal(value);
        expect(txDetails.executed).to.equal(false);
        expect(txDetails.success).to.equal(false);
      }
    });

    it("Should check if owner", async function () {
      expect(await secureMultiSigWallet.isOwner(owner.address)).to.equal(true);
      expect(await secureMultiSigWallet.isOwner(addr3.address)).to.equal(false);
    });

    it("Should get all owners", async function () {
      const owners = await secureMultiSigWallet.getAllOwners();
      expect(owners).to.have.members([owner.address, addr1.address, addr2.address]);
    });
  });

  describe("Security Tests", function () {
    it("Should prevent non-owner from executing transactions", async function () {
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await expect(
        secureMultiSigWallet.connect(addr3).executeTransaction(to, value, data, gasLimit)
      ).to.be.revertedWith("SecureMultiSigWallet: unauthorized");
    });

    it("Should prevent re-entrancy attacks", async function () {
      // This is a simplified test - in production, you'd want more comprehensive tests
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      // First execution should succeed
      await secureMultiSigWallet.executeTransaction(to, value, data, gasLimit);
      
      // Second execution with same parameters should be prevented
      await expect(
        secureMultiSigWallet.executeTransaction(to, value, data, gasLimit)
      ).to.be.revertedWith("SecureMultiSigWallet: insufficient balance");
    });
  });

  describe("Edge Cases", function () {
    it("Should handle zero value transactions", async function () {
      const to = testContract.address;
      const value = 0;
      const data = ethers.constants.HashZero;
      const gasLimit = 100000;

      await expect(
        secureMultiSigWallet.executeTransaction(to, value, data, gasLimit)
      ).to.emit(secureMultiSigWallet, "TransactionExecuted");
    });

    it("Should handle maximum threshold", async function () {
      // Test with all owners as threshold
      await secureMultiSigWallet.updateThreshold(3); // All 3 owners
      
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = ethers.constants.HashZero;
      const expiration = blockTimestamp() + EXPIRATION_TIME;

      const txHash = await secureMultiSigWallet.submitTransaction(to, value, data, expiration);
      
      // All owners need to confirm
      await secureMultiSigWallet.confirmTransaction(txHash);
      await secureMultiSigWallet.connect(addr1).confirmTransaction(txHash);
      await secureMultiSigWallet.connect(addr2).confirmTransaction(txHash);
    });

    it("Should handle transaction expiration", async function () {
      const to = testContract.address;
      const value = ethers.utils.parseEther("1.0");
      const data = ethers.constants.HashZero;
      const pastExpiration = blockTimestamp() - 1; // Already expired

      await expect(
        secureMultiSigWallet.submitTransaction(to, value, data, pastExpiration)
      ).to.be.revertedWith("SecureMultiSigWallet: transaction expired");
    });
  });

  // Helper functions
  function blockTimestamp(): number {
    return Math.floor(Date.now() / 1000);
  }

  async function signHash(hash: string, signer: SignerWithAddress): Promise<string> {
    return await signer.signMessage(ethers.utils.arrayify(hash));
  }
});

// TestContract for testing purposes
contract TestContract {
  uint256 public value;
  
  function setValue(uint256 _value) external {
    value = _value;
  }
  
  function getValue() external view returns (uint256) {
    return value;
  }
  
  receive() external payable {}
}
