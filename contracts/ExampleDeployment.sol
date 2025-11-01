// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Script.sol";
import "../DeployScript.sol";

/**
 * @title ExampleDeployment
 * @dev Example deployment script using Foundry
 */
contract ExampleDeployment is Script {
    DeployScript public deployer;
    
    // Configuration
    uint256 private constant SEPOLIA_CHAIN_ID = 11155111;
    uint256 private constant POLYGON_CHAIN_ID = 137;
    
    function setUp() public {}
    
    function run() public {
        // Get private key from environment
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        
        console.log("Starting cross-chain oracle deployment...");
        
        if (block.chainid == SEPOLIA_CHAIN_ID) {
            deployToSepolia(deployerPrivateKey);
        } else if (block.chainid == POLYGON_CHAIN_ID) {
            deployToPolygon(deployerPrivateKey);
        } else {
            console.log("Unsupported chain for deployment");
        }
    }
    
    function deployToSepolia(uint256 privateKey) public {
        vm.startBroadcast(privateKey);
        
        // Define owners for multi-sig
        address[] memory owners = new address[](3);
        owners[0] = 0x1234567890123456789012345678901234567890;
        owners[1] = 0x2345678901234567890123456789012345678901;
        owners[2] = 0x3456789012345678901234567890123456789012;
        
        // Deploy to Sepolia
        DeployScript newDeployer = new DeployScript();
        newDeployer.deploy(SEPOLIA_CHAIN_ID, owners);
        
        vm.stopBroadcast();
        
        console.log("Deployment to Sepolia completed!");
        printDeploymentAddresses();
    }
    
    function deployToPolygon(uint256 privateKey) public {
        vm.startBroadcast(privateKey);
        
        // Define owners for multi-sig
        address[] memory owners = new address[](3);
        owners[0] = 0x4567890123456789012345678901234567890123;
        owners[1] = 0x5678901234567890123456789012345678901234;
        owners[2] = 0x6789012345678901234567890123456789012345;
        
        // Deploy to Polygon
        DeployScript newDeployer = new DeployScript();
        newDeployer.deploy(POLYGON_CHAIN_ID, owners);
        
        vm.stopBroadcast();
        
        console.log("Deployment to Polygon completed!");
        printDeploymentAddresses();
    }
    
    function printDeploymentAddresses() public {
        (
            address oracleAddress,
            address layerZeroBridgeAddress,
            address wormholeBridgeAddress,
            address settlementCoordinatorAddress,
            address governanceAddress
        ) = deployer.getDeploymentAddresses();
        
        console.log("=== Deployment Addresses ===");
        console.log("Oracle:", oracleAddress);
        console.log("LayerZero Bridge:", layerZeroBridgeAddress);
        console.log("Wormhole Bridge:", wormholeBridgeAddress);
        console.log("Settlement Coordinator:", settlementCoordinatorAddress);
        console.log("Governance:", governanceAddress);
        console.log("============================");
    }
}
