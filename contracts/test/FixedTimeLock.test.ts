import { expect } from "chai";
import { ethers } from "hardhat";
import { SignerWithAddress } from "@nomiclabs/hardhat-ethers/signers";

describe("FixedTimeLock", function () {
  let fixedTimeLock: any;
  let owner: SignerWithAddress;
  let addr1: SignerWithAddress;
  let addr2: SignerWithAddress;
  let excludedContract: any;
  const DELAY = 86400; // 1 day in seconds
  const MIN_DELAY = 86400; // 1 day
  const MAX_DELAY = 2592000; // 30 days
  const GRACE_PERIOD = 1209600; // 14 days in seconds

  beforeEach(async function () {
    [owner, addr1, addr2] = await ethers.getSigners();

    // Deploy a test contract
    const TestContract = await ethers.getContractFactory("TestContract");
    excludedContract = await TestContract.deploy();
    await excludedContract.deployed();

    // Deploy FixedTimeLock
    const FixedTimeLock = await ethers.getContractFactory("FixedTimeLock");
    fixedTimeLock = await FixedTimeLock.deploy(DELAY);
    await fixedTimeLock.deployed();

    // Exclude a contract
    await fixedTimeLock.updateContractExclusion(excludedContract.address, true);
  });

  describe("Deployment", function () {
    it("Should set the correct owner", async function () {
      expect(await fixedTimeLock.owner()).to.equal(owner.address);
    });

    it("Should set the correct delay", async function () {
      expect(await fixedTimeLock.getDelay()).to.equal(DELAY);
    });

    it("Should set correct constants", async function () {
      expect(await fixedTimeLock.MINIMUM_DELAY()).to.equal(MIN_DELAY);
      expect(await fixedTimeLock.MAXIMUM_DELAY()).to.equal(MAX_DELAY);
      expect(await fixedTimeLock.GRACE_PERIOD()).to.equal(GRACE_PERIOD);
    });
  });

  describe("Queue Operations", function () {
    it("Should queue an operation successfully", async function () {
      const target = addr1.address;
      const data = ethers.utils.arrayify("0x1234");
      const delay = 86400; // 1 day

      await expect(fixedTimeLock.queueOperation(target, data, delay))
        .to.emit(fixedTimeLock, "OperationQueued")
        .withArgs(
          ethers.utils.id(target + ethers.utils.hexlify(data) + ethers.utils.hexlify(ethers.utils.solidityPack(["uint256"], [ethers.constants.Zero]))),
          target,
          ethers.utils.id(ethers.utils.hexlify(data)),
          ethers.BigNumber.from(ethers.constants.Zero).add(delay + (await ethers.provider.getBlockNumber())), // Approximate
          owner.address
        );
    });

    it("Should revert if target is zero address", async function () {
      const data = ethers.utils.arrayify("0x1234");
      await expect(
        fixedTimeLock.queueOperation(ethers.constants.AddressZero, data, DELAY)
      ).to.be.revertedWith("FixedTimeLock: zero address");
    });

    it("Should revert if contract is excluded", async function () {
      const data = ethers.utils.arrayify("0x1234");
      await expect(
        fixedTimeLock.queueOperation(excludedContract.address, data, DELAY)
      ).to.be.revertedWith("FixedTimeLock: target contract excluded");
    });

    it("Should revert if delay is out of bounds", async function () {
      const target = addr1.address;
      const data = ethers.utils.arrayify("0x1234");

      await expect(
        fixedTimeLock.queueOperation(target, data, MIN_DELAY - 1)
      ).to.be.revertedWith("FixedTimeLock: delay must be within bounds");

      await expect(
        fixedTimeLock.queueOperation(target, data, MAX_DELAY + 1)
      ).to.be.revertedWith("FixedTimeLock: delay must be within bounds");
    });

    it("Should revert if operation already exists", async function () {
      const target = addr1.address;
      const data = ethers.utils.arrayify("0x1234");

      await fixedTimeLock.queueOperation(target, data, DELAY);

      await expect(
        fixedTimeLock.queueOperation(target, data, DELAY)
      ).to.be.revertedWith("FixedTimeLock: operation already exists");
    });

    it("Should pause contract and prevent queuing", async function () {
      await fixedTimeLock.pause("test pause");
      
      const target = addr1.address;
      const data = ethers.utils.arrayify("0x1234");
      
      await expect(
        fixedTimeLock.queueOperation(target, data, DELAY)
      ).to.be.revertedWith("Pausable: paused");
    });
  });

  describe("Execute Operations", function () {
    let operationId: string;

    beforeEach(async function () {
      const target = addr1.address;
      const data = ethers.utils.arrayify("0x1234");
      const tx = await fixedTimeLock.queueOperation(target, data, DELAY);
      const receipt = await tx.wait();
      const event = receipt.events?.find((e: any) => e.event === "OperationQueued");
      operationId = event?.args?.id;
    });

    it("Should revert if operation not ready", async function () {
      await expect(
        fixedTimeLock.executeOperation(operationId, target, data)
      ).to.be.revertedWith("FixedTimeLock: operation not ready");
    });

    it("Should execute operation when ready", async function () {
      // Advance time to make operation ready
      await ethers.provider.send("evm_increaseTime", [DELAY]);
      await ethers.provider.send("evm_mine", []);

      // Make addr1 a contract that can receive calls
      await addr1.sendTransaction({ to: ethers.constants.AddressZero }); // Just to create address

      await expect(
        fixedTimeLock.executeOperation(operationId, target, data)
      ).to.emit(fixedTimeLock, "OperationExecuted");
    });

    it("Should revert if operation already executed", async function () {
      // Advance time
      await ethers.provider.send("evm_increaseTime", [DELAY]);
      await ethers.provider.send("evm_mine", []);

      // Execute once
      await fixedTimeLock.executeOperation(operationId, target, data);

      // Try to execute again
      await expect(
        fixedTimeLock.executeOperation(operationId, target, data)
      ).to.be.revertedWith("FixedTimeLock: operation does not exist");
    });

    it("Should revert if operation expired", async function () {
      // Advance time beyond grace period
      await ethers.provider.send("evm_increaseTime", [DELAY + GRACE_PERIOD + 1]);
      await ethers.provider.send("evm_mine", []);

      await expect(
        fixedTimeLock.executeOperation(operationId, target, data)
      ).to.be.revertedWith("FixedTimeLock: operation expired");
    });

    it("Should revert if target doesn't match", async function () {
      await ethers.provider.send("evm_increaseTime", [DELAY]);
      await ethers.provider.send("evm_mine", []);

      await expect(
        fixedTimeLock.executeOperation(operationId, addr2.address, data)
      ).to.be.revertedWith("FixedTimeLock: invalid target");
    });

    it("Should revert if data doesn't match", async function () {
      await ethers.provider.send("evm_increaseTime", [DELAY]);
      await ethers.provider.send("evm_mine", []);

      const differentData = ethers.utils.arrayify("0x5678");
      await expect(
        fixedTimeLock.executeOperation(operationId, target, differentData)
      ).to.be.revertedWith("FixedTimeLock: invalid target");
    });
  });

  describe("Cancel Operations", function () {
    let operationId: string;
    const target = addr1.address;
    const data = ethers.utils.arrayify("0x1234");

    beforeEach(async function () {
      const tx = await fixedTimeLock.queueOperation(target, data, DELAY);
      const receipt = await tx.wait();
      const event = receipt.events?.find((e: any) => e.event === "OperationQueued");
      operationId = event?.args?.id;
    });

    it("Should cancel operation successfully", async function () {
      await expect(fixedTimeLock.cancelOperation(operationId))
        .to.emit(fixedTimeLock, "OperationCancelled")
        .withArgs(operationId);
    });

    it("Should revert if trying to cancel non-existent operation", async function () {
      const fakeId = ethers.utils.id("fake-operation");
      await expect(
        fixedTimeLock.cancelOperation(fakeId)
      ).to.be.revertedWith("FixedTimeLock: operation does not exist");
    });

    it("Should revert if trying to cancel already executed operation", async function () {
      // Advance time and execute
      await ethers.provider.send("evm_increaseTime", [DELAY]);
      await ethers.provider.send("evm_mine", []);
      await fixedTimeLock.executeOperation(operationId, target, data);

      // Try to cancel
      await expect(
        fixedTimeLock.cancelOperation(operationId)
      ).to.be.revertedWith("FixedTimeLock: operation does not exist");
    });
  });

  describe("Mark Expired Operations", function () {
    let operationIds: string[];

    beforeEach(async function () {
      // Queue multiple operations
      for (let i = 0; i < 3; i++) {
        const target = ethers.Wallet.createRandom().address;
        const data = ethers.utils.arrayify("0x" + i.toString(16).padStart(8, "0"));
        const tx = await fixedTimeLock.queueOperation(target, data, DELAY);
        const receipt = await tx.wait();
        const event = receipt.events?.find((e: any) => e.event === "OperationQueued");
        operationIds.push(event?.args?.id);
      }
    });

    it("Should mark expired operations", async function () {
      // Advance time beyond grace period
      await ethers.provider.send("evm_increaseTime", [DELAY + GRACE_PERIOD + 1]);
      await ethers.provider.send("evm_mine", []);

      await expect(fixedTimeLock.markExpiredOperations(operationIds))
        .to.emit(fixedTimeLock, "OperationExpired")
        .withArgs(operationIds[0]);

      // Verify operations are marked as expired
      const op1 = await fixedTimeLock.getOperation(operationIds[0]);
      const op2 = await fixedTimeLock.getOperation(operationIds[1]);
      const op3 = await fixedTimeLock.getOperation(operationIds[2]);
      
      expect(op1.state).to.equal(4); // Expired state
      expect(op2.state).to.equal(4); // Expired state
      expect(op3.state).to.equal(4); // Expired state
    });
  });

  describe("Contract Exclusion", function () {
    it("Should update contract exclusion", async function () {
      const contract = ethers.Wallet.createRandom().address;
      
      await expect(fixedTimeLock.updateContractExclusion(contract, true))
        .to.emit(fixedTimeLock, "ContractExclusionUpdated")
        .withArgs(contract, true);

      expect(await fixedTimeLock.excludedContracts(contract)).to.equal(true);
    });
  });

  describe("Update Delay", function () {
    it("Should update delay successfully", async function () {
      const newDelay = 172800; // 2 days
      
      await expect(fixedTimeLock.updateDelay(newDelay))
        .to.emit(fixedTimeLock, "DelayUpdated");

      // Note: In the actual implementation, you'd check the new delay
      // This test verifies the event was emitted
    });

    it("Should revert if delay out of bounds", async function () {
      await expect(
        fixedTimeLock.updateDelay(MIN_DELAY - 1)
      ).to.be.revertedWith("FixedTimeLock: delay must be within bounds");

      await expect(
        fixedTimeLock.updateDelay(MAX_DELAY + 1)
      ).to.be.revertedWith("FixedTimeLock: delay must be within bounds");
    });
  });

  describe("Pausable Functions", function () {
    it("Should pause and unpause successfully", async function () {
      await expect(fixedTimeLock.pause("security issue"))
        .to.emit(fixedTimeLock, "Paused")
        .withArgs(owner.address, "security issue");

      await expect(fixedTimeLock.unpause("issue resolved"))
        .to.emit(fixedTimeLock, "Unpaused")
        .withArgs(owner.address, "issue resolved");
    });
  });

  describe("View Functions", function () {
    let operationId: string;
    const target = addr1.address;
    const data = ethers.utils.arrayify("0x1234");

    beforeEach(async function () {
      const tx = await fixedTimeLock.queueOperation(target, data, DELAY);
      const receipt = await tx.wait();
      const event = receipt.events?.find((e: any) => e.event === "OperationQueued");
      operationId = event?.args?.id;
    });

    it("Should return correct operation details", async function () {
      const operation = await fixedTimeLock.getOperation(operationId);
      
      expect(operation.target).to.equal(target);
      expect(operation.data).to.equal(ethers.utils.hexlify(data));
      expect(operation.state).to.equal(1); // Queued state
    });

    it("Should correctly determine if operation is ready", async function () {
      expect(await fixedTimeLock.isOperationReady(operationId)).to.equal(false);
      
      // Advance time
      await ethers.provider.send("evm_increaseTime", [DELAY]);
      await ethers.provider.send("evm_mine", []);
      
      expect(await fixedTimeLock.isOperationReady(operationId)).to.equal(true);
    });

    it("Should correctly determine if operation is executed", async function () {
      expect(await fixedTimeLock.isOperationExecuted(operationId)).to.equal(false);
      
      // Advance time and execute
      await ethers.provider.send("evm_increaseTime", [DELAY]);
      await ethers.provider.send("evm_mine", []);
      await fixedTimeLock.executeOperation(operationId, target, data);
      
      expect(await fixedTimeLock.isOperationExecuted(operationId)).to.equal(true);
    });

    it("Should compute operation ID correctly", async function () {
      const timestamp = await ethers.provider.getBlock("latest").then(b => b.timestamp);
      const blockNumber = await ethers.provider.getBlockNumber();
      
      const computedId = await fixedTimeLock.computeOperationId(
        target,
        data,
        timestamp,
        blockNumber
      );
      
      expect(computedId).to.equal(operationId);
    });
  });

  describe("Edge Cases", function () {
    it("Should handle zero-length data", async function () {
      const target = addr1.address;
      const data = ethers.utils.arrayify("0x");
      
      const tx = await fixedTimeLock.queueOperation(target, data, DELAY);
      const receipt = await tx.wait();
      const event = receipt.events?.find((e: any) => e.event === "OperationQueued");
      
      expect(event).to.not.be.undefined;
    });

    it("Should handle maximum delay", async function () {
      const target = addr1.address;
      const data = ethers.utils.arrayify("0x1234");
      
      await expect(
        fixedTimeLock.queueOperation(target, data, MAX_DELAY)
      ).to.emit(fixedTimeLock, "OperationQueued");
    });

    it("Should handle minimum delay", async function () {
      const target = addr1.address;
      const data = ethers.utils.arrayify("0x1234");
      
      await expect(
        fixedTimeLock.queueOperation(target, data, MIN_DELAY)
      ).to.emit(fixedTimeLock, "OperationQueued");
    });
  });
});

// TestContract for testing purposes
contract TestContract {
  uint256 public value;
  
  function setValue(uint256 _value) external {
    value = _value;
  }
  
  receive() external payable {}
}
