const hre = require("hardhat");

async function main() {
  console.log("🚀 Deploying SOVRGroceryToken to Base network...");

  // Get the deployer account
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying with account:", deployer.address);
  console.log("Account balance:", hre.ethers.utils.formatEther(await deployer.getBalance()));

  // Deploy the contract
  const SOVRGroceryToken = await hre.ethers.getContractFactory("SOVRGroceryToken");
  
  // For testing, use zero address as compliance contract
  const complianceContract = "0x0000000000000000000000000000000000000000";
  const platformName = "SOVR-x402-Grocery";
  
  console.log("Deploying SOVRGroceryToken...");
  const token = await SOVRGroceryToken.deploy(complianceContract, platformName);
  
  // Wait for deployment to be mined
  await token.deployed();
  
  console.log("✅ SOVRGroceryToken deployed to:", token.address);
  console.log("Network:", hre.network.name);
  console.log("Chain ID:", hre.network.config.chainId);
  
  // Verify the contract
  console.log("⏳ Waiting for block confirmations...");
  await token.deployTransaction.wait(5);
  
  console.log("🔍 Verifying contract on Etherscan...");
  try {
    await hre.run("verify:verify", {
      address: token.address,
      constructorArguments: [complianceContract, platformName],
    });
    console.log("✅ Contract verified successfully!");
  } catch (error) {
    console.log("❌ Verification failed:", error.message);
  }
  
  // Log important information
  console.log("\n📋 DEPLOYMENT SUMMARY:");
  console.log("Contract Address:", token.address);
  console.log("Deployer:", deployer.address);
  console.log("Network:", hre.network.name);
  console.log("Gas Used:", (await token.deployTransaction.wait()).gasUsed.toString());
  
  // Save deployment info to file
  const deploymentInfo = {
    contractAddress: token.address,
    deployerAddress: deployer.address,
    network: hre.network.name,
    chainId: hre.network.config.chainId,
    timestamp: new Date().toISOString(),
    blockNumber: (await token.deployTransaction.wait()).blockNumber,
  };
  
  require("fs").writeFileSync(
    "deployment-info.json",
    JSON.stringify(deploymentInfo, null, 2)
  );
  
  console.log("💾 Deployment info saved to deployment-info.json");
  console.log("\n🎉 Deployment completed successfully!");
}

// Execute deployment
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Deployment failed:", error);
    process.exit(1);
  });