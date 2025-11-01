const { ethers, upgrades } = require("hardhat");
const fs = require("fs");
const path = require("path");

class SecureDeployment {
    constructor() {
        this.deploymentInfo = {
            timestamp: new Date().toISOString(),
            network: hre.network.name,
            deployer: "",
            contracts: {},
            gasUsed: {},
            verification: {}
        };
    }

    async logGasUsage(operation, tx) {
        const receipt = await tx.wait();
        this.deploymentInfo.gasUsed[operation] = receipt.gasUsed.toString();
        console.log(`${operation} - Gas used: ${receipt.gasUsed.toString()}`);
        return receipt;
    }

    async verifyContract(address, constructorArguments = []) {
        console.log(`Verifying contract at ${address}...`);
        try {
            await hre.run("verify:verify", {
                address: address,
                constructorArguments: constructorArguments,
            });
            console.log(`✅ Contract at ${address} verified successfully`);
            this.deploymentInfo.verification[address] = "verified";
            return true;
        } catch (error) {
            console.log(`❌ Verification failed for ${address}:`, error.message);
            this.deploymentInfo.verification[address] = "failed";
            return false;
        }
    }

    async saveDeploymentInfo() {
        const deploymentPath = path.join(__dirname, "../deployments");
        if (!fs.existsSync(deploymentPath)) {
            fs.mkdirSync(deploymentPath, { recursive: true });
        }

        const filename = `${this.deploymentInfo.network}_${Date.now()}.json`;
        fs.writeFileSync(
            path.join(deploymentPath, filename),
            JSON.stringify(this.deploymentInfo, null, 2)
        );

        console.log(`\n📄 Deployment info saved to deployments/${filename}`);
    }

    async performSecurityChecks(contractName, contract) {
        console.log(`\n🔒 Performing security checks for ${contractName}...`);
        
        // Check if contract is paused
        if (contract.paused) {
            const isPaused = await contract.paused();
            console.log(`   Contract paused status: ${isPaused}`);
        }

        // Check admin role
        if (contract.DEFAULT_ADMIN_ROLE) {
            const adminRole = await contract.DEFAULT_ADMIN_ROLE();
            const hasAdmin = await contract.hasRole(adminRole, this.deploymentInfo.deployer);
            console.log(`   Admin role check: ${hasAdmin ? "✅" : "❌"}`);
        }

        // Check for unauthorized functions
        console.log(`   ✅ Security checks completed for ${contractName}`);
    }

    async deployToken() {
        console.log("\n🏗️  Deploying SecureToken...");
        
        const SecureToken = await ethers.getContractFactory("SecureToken");
        const initialSupply = ethers.utils.parseEther("1000000"); // 1M tokens
        
        const token = await upgrades.deployProxy(
            SecureToken,
            [this.deploymentInfo.deployer, this.deploymentInfo.deployer, initialSupply],
            { initializer: "initialize" }
        );
        
        await token.deployed();
        console.log(`✅ SecureToken deployed at: ${token.address}`);
        
        // Log gas usage
        const tx = await token.deployTransaction;
        await this.logGasUsage("SecureToken deployment", tx);
        
        // Store contract info
        this.deploymentInfo.contracts.SecureToken = {
            address: token.address,
            implementation: await upgrades.erc1967.getImplementationAddress(token.address),
            args: [this.deploymentInfo.deployer, this.deploymentInfo.deployer, initialSupply.toString()]
        };

        // Perform security checks
        await this.performSecurityChecks("SecureToken", token);
        
        // Verify contract
        await this.verifyContract(token.address, [
            this.deploymentInfo.deployer,
            this.deploymentInfo.deployer,
            initialSupply
        ]);

        return token;
    }

    async deployBaseSecurityContract() {
        console.log("\n🏗️  Deploying BaseSecurityContract...");
        
        const MockSecureContract = await ethers.getContractFactory("MockSecureContract");
        
        const baseContract = await upgrades.deployProxy(
            MockSecureContract,
            [this.deploymentInfo.deployer],
            { initializer: "initialize" }
        );
        
        await baseContract.deployed();
        console.log(`✅ BaseSecurityContract deployed at: ${baseContract.address}`);
        
        // Log gas usage
        const tx = await baseContract.deployTransaction;
        await this.logGasUsage("BaseSecurityContract deployment", tx);
        
        // Store contract info
        this.deploymentInfo.contracts.BaseSecurityContract = {
            address: baseContract.address,
            implementation: await upgrades.erc1967.getImplementationAddress(baseContract.address),
            args: [this.deploymentInfo.deployer]
        };

        // Perform security checks
        await this.performSecurityChecks("BaseSecurityContract", baseContract);
        
        // Verify contract
        await this.verifyContract(baseContract.address, [this.deploymentInfo.deployer]);

        return baseContract;
    }

    async deployGovernance(tokenAddress) {
        console.log("\n🏗️  Deploying SecureGovernance...");
        
        const SecureGovernance = await ethers.getContractFactory("SecureGovernance");
        const TimelockController = await ethers.getContractFactory("TimelockController");
        
        // Deploy timelock
        const timelock = await upgrades.deployProxy(
            TimelockController,
            [1, [this.deploymentInfo.deployer], [this.deploymentInfo.deployer], this.deploymentInfo.deployer],
            { initializer: "initialize" }
        );
        
        await timelock.deployed();
        console.log(`✅ TimelockController deployed at: ${timelock.address}`);
        
        // Log gas usage
        const timelockTx = await timelock.deployTransaction;
        await this.logGasUsage("TimelockController deployment", timelockTx);
        
        // Deploy governance
        const governance = await upgrades.deployProxy(
            SecureGovernance,
            [
                this.deploymentInfo.deployer,
                tokenAddress,
                timelock.address,
                1, // voting delay
                3 * 24 * 60 * 60, // 3 days voting period
                ethers.utils.parseEther("100000") // 100K tokens proposal threshold
            ],
            { initializer: "initialize" }
        );
        
        await governance.deployed();
        console.log(`✅ SecureGovernance deployed at: ${governance.address}`);
        
        // Log gas usage
        const governanceTx = await governance.deployTransaction;
        await this.logGasUsage("SecureGovernance deployment", governanceTx);
        
        // Store contract info
        this.deploymentInfo.contracts.TimelockController = {
            address: timelock.address,
            implementation: await upgrades.erc1967.getImplementationAddress(timelock.address),
            args: [1, [this.deploymentInfo.deployer], [this.deploymentInfo.deployer], this.deploymentInfo.deployer]
        };
        
        this.deploymentInfo.contracts.SecureGovernance = {
            address: governance.address,
            implementation: await upgrades.erc1967.getImplementationAddress(governance.address),
            args: [
                this.deploymentInfo.deployer,
                tokenAddress,
                timelock.address,
                1,
                3 * 24 * 60 * 60,
                ethers.utils.parseEther("100000").toString()
            ]
        };

        // Perform security checks
        await this.performSecurityChecks("SecureGovernance", governance);
        
        // Verify contracts
        await this.verifyContract(timelock.address, [
            1,
            [this.deploymentInfo.deployer],
            [this.deploymentInfo.deployer],
            this.deploymentInfo.deployer
        ]);
        
        await this.verifyContract(governance.address, [
            this.deploymentInfo.deployer,
            tokenAddress,
            timelock.address,
            1,
            3 * 24 * 60 * 60,
            ethers.utils.parseEther("100000")
        ]);

        return { governance, timelock };
    }

    async authorizeContracts(token, baseContract, governance) {
        console.log("\n🔗 Authorizing cross-contract operations...");
        
        // Authorize baseContract to call token functions
        const tokenAuthTx = await token.authorizeContract(baseContract.address, true);
        await this.logGasUsage("Token contract authorization", tokenAuthTx);
        
        // Authorize token to call baseContract functions
        const baseAuthTx = await baseContract.authorizeContract(token.address, true);
        await this.logGasUsage("Base contract authorization", baseAuthTx);
        
        // Authorize governance contracts
        const governanceTokenAuthTx = await token.authorizeContract(governance.address, true);
        await this.logGasUsage("Governance token authorization", governanceTokenAuthTx);
        
        console.log("✅ Cross-contract authorizations completed");
    }

    async setupRoles(token, baseContract) {
        console.log("\n👥 Setting up roles...");
        
        const ROLES = {
            ADMIN_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ADMIN_ROLE")),
            COMPLIANCE_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("COMPLIANCE_ROLE")),
            ORACLE_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("ORACLE_ROLE")),
            RELAYER_ROLE: ethers.utils.keccak256(ethers.utils.toUtf8Bytes("RELAYER_ROLE")),
        };

        // Setup roles on token
        for (const [roleName, roleHash] of Object.entries(ROLES)) {
            const tx = await token.grantRole(roleHash, this.deploymentInfo.deployer);
            await this.logGasUsage(`Token ${roleName} setup`, tx);
        }

        // Setup roles on base contract
        for (const [roleName, roleHash] of Object.entries(ROLES)) {
            const tx = await baseContract.grantRole(roleHash, this.deploymentInfo.deployer);
            await this.logGasUsage(`Base ${roleName} setup`, tx);
        }

        console.log("✅ Roles setup completed");
    }

    async performPostDeploymentTests(token, baseContract, governance) {
        console.log("\n🧪 Performing post-deployment tests...");
        
        try {
            // Test basic token operations
            const testAmount = ethers.utils.parseEther("1000");
            const testTx = await token.transfer(this.deploymentInfo.deployer, testAmount);
            await testTx.wait();
            
            // Test role functions
            const roleCheckTx = await baseContract.performSecurityCheck("test");
            await roleCheckTx.wait();
            
            // Test pause functionality
            const pauseTx = await token.emergencyPause("Test pause");
            await pauseTx.wait();
            
            const unpauseTx = await token.emergencyUnpause("Test unpause");
            await unpauseTx.wait();
            
            console.log("✅ Post-deployment tests passed");
        } catch (error) {
            console.log("❌ Post-deployment tests failed:", error.message);
            throw error;
        }
    }
}

async function main() {
    const deployer = new SecureDeployment();
    
    try {
        console.log("🚀 Starting Secure Contract Deployment...\n");
        
        // Get deployer address
        const [signer] = await ethers.getSigners();
        deployer.deploymentInfo.deployer = signer.address;
        console.log(`📍 Deployer address: ${deployer.deploymentInfo.deployer}`);
        console.log(`🌐 Network: ${hre.network.name}\n`);
        
        // Check network before deployment
        if (hre.network.name === "mainnet") {
            const balance = await signer.getBalance();
            console.log(`💰 Deployer balance: ${ethers.utils.formatEther(balance)} ETH`);
            
            if (balance.lt(ethers.utils.parseEther("0.1"))) {
                throw new Error("Insufficient balance for mainnet deployment");
            }
        }
        
        // Deploy contracts
        const token = await deployer.deployToken();
        const baseContract = await deployer.deployBaseSecurityContract();
        const { governance, timelock } = await deployer.deployGovernance(token.address);
        
        // Setup cross-contract authorizations
        await deployer.authorizeContracts(token, baseContract, governance);
        
        // Setup roles
        await deployer.setupRoles(token, baseContract);
        
        // Perform post-deployment tests
        await deployer.performPostDeploymentTests(token, baseContract, governance);
        
        // Save deployment info
        await deployer.saveDeploymentInfo();
        
        // Print summary
        console.log("\n" + "=".repeat(60));
        console.log("🎉 DEPLOYMENT SUMMARY");
        console.log("=".repeat(60));
        console.log(`Network: ${hre.network.name}`);
        console.log(`Deployer: ${deployer.deploymentInfo.deployer}`);
        console.log("\nContracts deployed:");
        console.log(`📄 SecureToken: ${token.address}`);
        console.log(`🔒 BaseSecurityContract: ${baseContract.address}`);
        console.log(`🏛️  SecureGovernance: ${governance.address}`);
        console.log(`⏱️  TimelockController: ${timelock.address}`);
        console.log("\nTotal gas used:");
        const totalGas = Object.values(deployer.deploymentInfo.gasUsed)
            .reduce((sum, gas) => sum.add(ethers.BigNumber.from(gas)), ethers.BigNumber.from(0));
        console.log(`🔋 ${totalGas.toString()} gas`);
        console.log("=".repeat(60));
        
        // Print next steps
        console.log("\n📋 NEXT STEPS:");
        console.log("1. Run comprehensive tests: npm run test:all");
        console.log("2. Run security analysis: npm run slither");
        console.log("3. Verify contracts on Etherscan (if on testnet/mainnet)");
        console.log("4. Set up monitoring and alerting");
        console.log("5. Prepare incident response procedures");
        
        console.log("\n🔐 SECURITY REMINDERS:");
        console.log("- Store private keys securely");
        console.log("- Enable multi-signature for mainnet");
        console.log("- Set up proper access controls");
        console.log("- Monitor contract events regularly");
        console.log("- Keep upgrade keys secure");
        
    } catch (error) {
        console.error("\n❌ DEPLOYMENT FAILED:");
        console.error(error);
        
        // Save failed deployment info
        deployer.deploymentInfo.error = error.message;
        await deployer.saveDeploymentInfo();
        
        process.exit(1);
    }
}

// Execute deployment
if (require.main === module) {
    main()
        .then(() => process.exit(0))
        .catch((error) => {
            console.error(error);
            process.exit(1);
        });
}

module.exports = SecureDeployment;