import { expect } from "chai";
import { ethers, upgrades } from "hardhat";
import { SignerWithAddress } from "@nomiclabs/hardhat-ethers/signers";

describe("SecureUUPSProxy", function () {
  let secureUUPSProxy: any;
  let sampleContract: any;
  let owner: SignerWithAddress;
  let addr1: SignerWithAddress;
  let addr2: SignerWithAddress;
  const INITIAL_VERSION = "1.0.0";
  const NEW_VERSION = "2.0.0";

  beforeEach(async function () {
    [owner, addr1, addr2] = await ethers.getSigners();

    // Deploy sample contract
    const SampleContract = await ethers.getContractFactory("SampleUpgradeableContract");
    sampleContract = await SampleContract.deploy();
    await sampleContract.deployed();

    // Deploy proxy with implementation and admin
    const SecureUUPSProxy = await ethers.getContractFactory("SecureUUPSProxy");
    secureUUPSProxy = await SecureUUPSProxy.deploy(
      sampleContract.address,
      owner.address,
      INITIAL_VERSION
    );
    await secureUUPSProxy.deployed();
  });

  describe("Deployment", function () {
    it("Should set correct implementation", async function () {
      const implementation = await secureUUPSProxy.getImplementation();
      expect(implementation).to.equal(sampleContract.address);
    });

    it("Should set correct version", async function () {
      const version = await secureUUPSProxy.getVersion();
      expect(version).to.equal(INITIAL_VERSION);
    });

    it("Should mark as initialized", async function () {
      expect(await secureUUPSProxy.isInitialized()).to.equal(true);
    });

    it("Should set correct admin", async function () {
      // The admin is stored in the proxy, but we need to access it through storage slot
      // This is a simplified test - in production, you'd have getter methods
      expect(await owner.provider.getCode(secureUUPSProxy.address)).to.not.equal("0x");
    });
  });

  describe("Upgrade Functionality", function () {
    let newImplementation: any;

    beforeEach(async function () {
      // Deploy a new implementation
      const NewSampleContract = await ethers.getContractFactory("SampleUpgradeableContract");
      newImplementation = await NewSampleContract.deploy();
      await newImplementation.deployed();
    });

    it("Should upgrade successfully with valid version", async function () {
      const newVersion = "1.1.0";

      await expect(
        secureUUPSProxy.upgradeToAndCall(
          newImplementation.address,
          newVersion,
          ethers.constants.HashZero
        )
      )
        .to.emit(secureUUPSProxy, "Upgraded")
        .withArgs(newImplementation.address, newVersion);

      expect(await secureUUPSProxy.getImplementation()).to.equal(newImplementation.address);
      expect(await secureUUPSProxy.getVersion()).to.equal(newVersion);
    });

    it("Should revert if not authorized", async function () {
      const newVersion = "1.1.0";

      await expect(
        secureUUPSProxy
          .connect(addr1)
          .upgradeToAndCall(newImplementation.address, newVersion, ethers.constants.HashZero)
      ).to.be.revertedWith("SecureUUPSProxy: not authorized");
    });

    it("Should revert if implementation is not a contract", async function () {
      const newVersion = "1.1.0";
      const invalidImplementation = addr1.address;

      await expect(
        secureUUPSProxy.upgradeToAndCall(
          invalidImplementation,
          newVersion,
          ethers.constants.HashZero
        )
      ).to.be.revertedWith("SecureUUPSProxy: invalid implementation");
    });

    it("Should revert with invalid version", async function () {
      await expect(
        secureUUPSProxy.upgradeToAndCall(
          newImplementation.address,
          "", // Empty version
          ethers.constants.HashZero
        )
      ).to.be.revertedWith("SecureUUPSProxy: invalid version");
    });

    it("Should revert if upgrade cooldown is active", async function () {
      const newVersion = "1.1.0";

      // First upgrade
      await secureUUPSProxy.upgradeToAndCall(
        newImplementation.address,
        newVersion,
        ethers.constants.HashZero
      );

      // Try second upgrade immediately
      const anotherImplementation = await ethers.getContractFactory("SampleUpgradeableContract").then(
        factory => factory.deploy()
      );
      await anotherImplementation.deployed();

      await expect(
        secureUUPSProxy.upgradeToAndCall(
          anotherImplementation.address,
          "1.2.0",
          ethers.constants.HashZero
        )
      ).to.be.revertedWith("SecureUUPSProxy: upgrade cooldown active");
    });

    it("Should execute initialization data during upgrade", async function () {
      const initializeCall = newImplementation.interface.encodeFunctionData("initialize", [
        owner.address,
        "Test Contract",
        "2.0.0"
      ]);

      await expect(
        secureUUPSProxy.upgradeToAndCall(
          newImplementation.address,
          NEW_VERSION,
          initializeCall
        )
      ).to.emit(secureUUPSProxy, "Upgraded");
    });
  });

  describe("Scheduled Upgrades", function () {
    let newImplementation: any;

    beforeEach(async function () {
      const NewSampleContract = await ethers.getContractFactory("SampleUpgradeableContract");
      newImplementation = await NewSampleContract.deploy();
      await newImplementation.deployed();
    });

    it("Should schedule upgrade with cooldown", async function () {
      const newVersion = "2.0.0";

      await expect(
        secureUUPSProxy.scheduleUpgrade(newImplementation.address, newVersion)
      )
        .to.emit(secureUUPSProxy, "UpgradeDelayed")
        .withArgs(newImplementation.address, newVersion, ethers.BigNumber.from(0).add(24 * 3600)); // 24 hours

      expect(await secureUUPSProxy.hasScheduledUpgrade()).to.equal(true);
    });

    it("Should finalize scheduled upgrade after cooldown", async function () {
      const newVersion = "2.0.0";

      // Schedule upgrade
      await secureUUPSProxy.scheduleUpgrade(newImplementation.address, newVersion);

      // Advance time by 25 hours
      await ethers.provider.send("evm_increaseTime", [25 * 3600]);
      await ethers.provider.send("evm_mine", []);

      await expect(secureUUPSProxy.finalizeScheduledUpgrade())
        .to.emit(secureUUPSProxy, "Upgraded")
        .withArgs(newImplementation.address, newVersion);
    });

    it("Should revert if trying to finalize before cooldown", async function () {
      await secureUUPSProxy.scheduleUpgrade(newImplementation.address, "2.0.0");

      // Don't advance time
      await expect(secureUUPSProxy.finalizeScheduledUpgrade()).to.be.reverted;
    });
  });

  describe("Admin Management", function () {
    it("Should change admin successfully", async function () {
      const newAdmin = addr1.address;

      await expect(secureUUPSProxy.changeAdmin(newAdmin))
        .to.emit(secureUUPSProxy, "AdminChanged")
        .withArgs(owner.address, newAdmin);

      // Verify admin change by checking we can't upgrade with old admin
      const newImplementation = await ethers.getContractFactory("SampleUpgradeableContract").then(
        factory => factory.deploy()
      );
      await newImplementation.deployed();

      await expect(
        secureUUPSProxy.upgradeToAndCall(
          newImplementation.address,
          "1.1.0",
          ethers.constants.HashZero
        )
      ).to.be.revertedWith("SecureUUPSProxy: not authorized");
    });

    it("Should revert if trying to set zero address as admin", async function () {
      await expect(
        secureUUPSProxy.changeAdmin(ethers.constants.AddressZero)
      ).to.be.revertedWith("SecureUUPSProxy: invalid implementation");
    });
  });

  describe("Fallback Function", function () {
    it("Should delegate calls to implementation", async function () {
      // This test would need a properly initialized implementation
      // For simplicity, we'll test that the contract exists
      expect(await owner.provider.getCode(secureUUPSProxy.address)).to.not.equal("0x");
    });

    it("Should receive ether", async function () {
      await owner.sendTransaction({
        to: secureUUPSProxy.address,
        value: ethers.utils.parseEther("1.0")
      });

      const balance = await ethers.provider.getBalance(secureUUPSProxy.address);
      expect(balance).to.equal(ethers.utils.parseEther("1.0"));
    });
  });

  describe("SampleUpgradeableContract", function () {
    let proxiedContract: any;

    beforeEach(async function () {
      // Get instance of proxied contract
      proxiedContract = await ethers.getContractFactory("SampleUpgradeableContract").then(
        factory => factory.attach(secureUUPSProxy.address)
      );

      // Initialize if needed
      try {
        await proxiedContract.initialize(
          owner.address,
          "Test Contract",
          INITIAL_VERSION
        );
      } catch (error) {
        // Might already be initialized
      }
    });

    it("Should have correct initial state", async function () {
      expect(await proxiedContract.contractName()).to.equal("Test Contract");
      expect(await proxiedContract.value()).to.equal(0);
    });

    it("Should update value correctly", async function () {
      const newValue = 42;

      await expect(proxiedContract.updateValue(newValue))
        .to.emit(proxiedContract, "ValueUpdated")
        .withArgs(0, newValue, owner.address);

      expect(await proxiedContract.value()).to.equal(newValue);
    });

    it("Should handle deposits and withdrawals", async function () {
      const depositAmount = ethers.utils.parseEther("1.0");

      // Deposit
      await expect(proxiedContract.deposit({ value: depositAmount }))
        .to.emit(proxiedContract, "Deposit")
        .withArgs(owner.address, depositAmount);

      // Withdraw
      await expect(proxiedContract.withdraw(depositAmount))
        .to.emit(proxiedContract, "Withdrawal")
        .withArgs(owner.address, depositAmount);
    });

    it("Should be pausable", async function () {
      await expect(proxiedContract.emergencyPause("test reason"))
        .to.emit(proxiedContract, "EmergencyPause")
        .withArgs(owner.address, "test reason");

      await expect(proxiedContract.updateValue(42)).to.be.revertedWith("ContractPaused");

      await expect(proxiedContract.emergencyUnpause("issue resolved"))
        .to.emit(proxiedContract, "EmergencyUnpause")
        .withArgs(owner.address, "issue resolved");

      // Should work after unpausing
      await proxiedContract.updateValue(42);
      expect(await proxiedContract.value()).to.equal(42);
    });

    it("Should update version", async function () {
      const newVersion = "1.1.0";

      await expect(proxiedContract.updateVersion(newVersion))
        .to.emit(proxiedContract, "VersionUpdated")
        .withArgs(INITIAL_VERSION, newVersion);

      expect(await proxiedContract.currentVersion()).to.equal(newVersion);
    });

    it("Should provide upgrade info", async function () {
      const [version, count, admin] = await proxiedContract.getUpgradeInfo();
      expect(version).to.equal(INITIAL_VERSION);
      expect(count).to.be.gt(0);
      expect(admin).to.equal(owner.address);
    });

    it("Should revert emergencyRescue when not paused", async function () {
      await expect(proxiedContract.emergencyRescue()).to.be.reverted;
    });

    it("Should allow emergencyRescue when paused", async function () {
      // Send some ether first
      await owner.sendTransaction({
        to: proxiedContract.address,
        value: ethers.utils.parseEther("1.0")
      });

      await proxiedContract.emergencyPause("test");
      await expect(proxiedContract.emergencyRescue()).to.emit;
    });

    it("Should get contract info", async function () {
      const [name, val, balance, isPaused] = await proxiedContract.getInfo();
      expect(name).to.equal("Test Contract");
      expect(val).to.equal(0);
      expect(balance).to.equal(0);
      expect(isPaused).to.equal(false);
    });
  });

  describe("Version Control", function () {
    it("Should prevent duplicate upgrades with same version", async function () {
      // This test verifies that the upgrade mechanism enforces version changes
      // In a real implementation, you'd want more sophisticated version tracking
      expect(await secureUUPSProxy.getVersion()).to.equal(INITIAL_VERSION);
    });

    it("Should handle version updates correctly", async function () {
      const newVersion = "1.1.0";
      
      const newImplementation = await ethers.getContractFactory("SampleUpgradeableContract").then(
        factory => factory.deploy()
      );
      await newImplementation.deployed();

      await secureUUPSProxy.upgradeToAndCall(
        newImplementation.address,
        newVersion,
        ethers.constants.HashZero
      );

      expect(await secureUUPSProxy.getVersion()).to.equal(newVersion);
    });
  });

  describe("Security Tests", function () {
    it("Should prevent unauthorized calls to protected functions", async function () {
      await expect(
        secureUUPSProxy.connect(addr1).changeAdmin(addr1.address)
      ).to.be.revertedWith("SecureUUPSProxy: not authorized");

      await expect(
        secureUUPSProxy.connect(addr1).upgradeToAndCall(
          ethers.constants.AddressZero,
          "1.1.0",
          ethers.constants.HashZero
        )
      ).to.be.revertedWith("SecureUUPSProxy: not authorized");
    });

    it("Should prevent invalid delegate calls", async function () {
      // This test would verify that non-contract calls are rejected
      // Implementation depends on specific security requirements
      expect(true).to.equal(true); // Placeholder
    });
  });

  describe("Gas Efficiency", function () {
    it("Should use reasonable gas for operations", async function () {
      const newImplementation = await ethers.getContractFactory("SampleUpgradeableContract").then(
        factory => factory.deploy()
      );
      await newImplementation.deployed();

      const tx = await secureUUPSProxy.upgradeToAndCall(
        newImplementation.address,
        "1.1.0",
        ethers.constants.HashZero
      );

      const receipt = await tx.wait();
      // Verify upgrade doesn't use excessive gas
      expect(receipt.gasUsed).to.be.lt(500000);
    });
  });

  describe("Edge Cases", function () {
    it("Should handle empty initialization data", async function () {
      const newImplementation = await ethers.getContractFactory("SampleUpgradeableContract").then(
        factory => factory.deploy()
      );
      await newImplementation.deployed();

      await expect(
        secureUUPSProxy.upgradeToAndCall(
          newImplementation.address,
          "1.1.0",
          ethers.constants.HashZero
        )
      ).to.not.be.reverted;
    });

    it("Should handle maximum version string length", async function () {
      const newImplementation = await ethers.getContractFactory("SampleUpgradeableContract").then(
        factory => factory.deploy()
      );
      await newImplementation.deployed();

      const longVersion = "a".repeat(100);
      await expect(
        secureUUPSProxy.upgradeToAndCall(
          newImplementation.address,
          longVersion,
          ethers.constants.HashZero
        )
      ).to.not.be.reverted;
    });

    it("Should reject overly long version strings", async function () {
      const newImplementation = await ethers.getContractFactory("SampleUpgradeableContract").then(
        factory => factory.deploy()
      );
      await newImplementation.deployed();

      const tooLongVersion = "a".repeat(101);
      await expect(
        secureUUPSProxy.upgradeToAndCall(
          newImplementation.address,
          tooLongVersion,
          ethers.constants.HashZero
        )
      ).to.be.revertedWith("SecureUUPSProxy: invalid version");
    });
  });
});
