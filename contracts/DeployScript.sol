// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Script.sol";
import "../oracles/Oracle.sol";
import "../bridges/LayerZeroBridge.sol";
import "../bridges/WormholeBridge.sol";
import "../settlement/SettlementCoordinator.sol";
import "../governance/CrossChainGovernance.sol";

/**
 * @title DeployScript
 * @dev Deployment script for cross-chain oracle contracts
 */
contract DeployScript is Script {
    // Configuration
    struct NetworkConfig {
        uint256 chainId;
        address layerZeroEndpoint;
        address wormholeCore;
        address[] owners;
        uint256 requiredConfirmations;
        uint256 maxDelay;
    }
    
    mapping(uint256 => NetworkConfig) public networkConfigs;
    
    // Contract instances
    Oracle public oracle;
    LayerZeroBridge public layerZeroBridge;
    WormholeBridge public wormholeBridge;
    SettlementCoordinator public settlementCoordinator;
    CrossChainGovernance public governance;
    
    // Events
    event ContractDeployed(string contractName, address contractAddress);
    event NetworkConfigured(uint256 chainId);
    event DeploymentCompleted();
    
    constructor() {
        setupNetworkConfigs();
    }
    
    function setupNetworkConfigs() internal {
        // Ethereum Mainnet
        networkConfigs[1] = NetworkConfig({
            chainId: 1,
            layerZeroEndpoint: 0x66A71Dcef29A0fFBiE4a5a8fBCbFC1ae53649Ad4, // LayerZero mainnet
            wormholeCore: 0x98f3c9e6E3fAce36bAAd05FE09d375Ef1464288B, // Wormhole mainnet
            owners: new address[](0), // To be set
            requiredConfirmations: 3,
            maxDelay: 86400
        });
        
        // Polygon
        networkConfigs[137] = NetworkConfig({
            chainId: 137,
            layerZeroEndpoint: 0x0BF3dE8c5D9638E57F552a3aD517e4F5A95e90dB,
            wormholeCore: 0x2d5591CF6d4D4e90b5a8E9cD8C3F53C2E4A1d0F6,
            owners: new address[](0), // To be set
            requiredConfirmations: 3,
            maxDelay: 86400
        });
        
        // Arbitrum
        networkConfigs[42161] = NetworkConfig({
            chainId: 42161,
            layerZeroEndpoint: 0x6aB5Ae6822647a7AE0ED5ae2d489dA8C9e7c7D4B,
            wormholeCore: 0xA54322944EdF8D3aB0A9e1C8d98c8d5b8C5e3c9F,
            owners: new address[](0), // To be set
            requiredConfirmations: 3,
            maxDelay: 86400
        });
        
        // BSC
        networkConfigs[56] = NetworkConfig({
            chainId: 56,
            layerZeroEndpoint: 0x4D73AdB72bCfa3D8F8E75b77aFe51e26e23FdF5a,
            wormholeCore: 0x8DBF7B9B1a3C3D7C3B9A1F2D4E5F6A8B0C9D2E5F,
            owners: new address[](0), // To be set
            requiredConfirmations: 3,
            maxDelay: 86400
        });
    }
    
    function deploy(uint256 chainId, address[] memory owners) public {
        NetworkConfig memory config = networkConfigs[chainId];
        
        require(config.owners.length == 0 || config.owners[0] != address(0), 
               "Network not configured");
        
        // Set owners
        config.owners = owners;
        
        // Deploy Oracle
        console.log("Deploying Oracle...");
        oracle = new Oracle(
            owners,
            config.requiredConfirmations,
            config.maxDelay
        );
        emit ContractDeployed("Oracle", address(oracle));
        
        // Deploy LayerZero Bridge
        console.log("Deploying LayerZeroBridge...");
        layerZeroBridge = new LayerZeroBridge(
            owners,
            config.requiredConfirmations,
            config.maxDelay,
            config.layerZeroEndpoint,
            address(oracle)
        );
        emit ContractDeployed("LayerZeroBridge", address(layerZeroBridge));
        
        // Deploy Wormhole Bridge
        console.log("Deploying WormholeBridge...");
        wormholeBridge = new WormholeBridge(
            owners,
            config.requiredConfirmations,
            config.maxDelay,
            config.wormholeCore,
            address(oracle),
            1,
            10000
        );
        emit ContractDeployed("WormholeBridge", address(wormholeBridge));
        
        // Deploy Settlement Coordinator
        console.log("Deploying SettlementCoordinator...");
        settlementCoordinator = new SettlementCoordinator(
            owners,
            config.requiredConfirmations,
            config.maxDelay,
            address(oracle)
        );
        emit ContractDeployed("SettlementCoordinator", address(settlementCoordinator));
        
        // Deploy Governance
        console.log("Deploying CrossChainGovernance...");
        governance = new CrossChainGovernance(
            owners,
            config.requiredConfirmations,
            config.maxDelay,
            address(layerZeroBridge),
            address(oracle),
            address(settlementCoordinator)
        );
        emit ContractDeployed("CrossChainGovernance", address(governance));
        
        // Configure contracts
        configureContracts(chainId);
        
        emit DeploymentCompleted();
    }
    
    function configureContracts(uint256 chainId) internal {
        NetworkConfig memory config = networkConfigs[chainId];
        
        // Configure supported chains
        if (chainId == 1) { // Ethereum
            layerZeroBridge.addSupportedChain(137, 109); // Polygon
            layerZeroBridge.addSupportedChain(42161, 110); // Arbitrum
            layerZeroBridge.addSupportedChain(56, 102); // BSC
            
            wormholeBridge.addSupportedChain(137, 5); // Polygon
            wormholeBridge.addSupportedChain(42161, 23); // Arbitrum
            wormholeBridge.addSupportedChain(56, 14); // BSC
        }
        
        // Configure oracle
        configureOracle();
        
        // Configure governance
        configureGovernance();
    }
    
    function configureOracle() internal {
        // Configure ETH/USD
        oracle.configureOracle(
            keccak256("ETH/USD"),
            IOracle.OracleType.CHAINLINK,
            0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419, // Chainlink ETH/USD
            address(0x2001), // Mock Tellor
            500000, // 5% max deviation
            3600 // 1 hour heartbeat
        );
        
        // Configure BTC/USD
        oracle.configureOracle(
            keccak256("BTC/USD"),
            IOracle.OracleType.CHAINLINK,
            0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c, // Chainlink BTC/USD
            address(0x2002), // Mock Tellor
            500000, // 5% max deviation
            3600 // 1 hour heartbeat
        );
        
        // Configure BTC/ETH
        oracle.configureOracle(
            keccak256("BTC/ETH"),
            IOracle.OracleType.CHAINLINK,
            0xdeb987F33B6Ba4c7dcc66aCdAd1e43F9c9d4f4b9, // Chainlink BTC/ETH
            address(0x2003), // Mock Tellor
            500000, // 5% max deviation
            3600 // 1 hour heartbeat
        );
        
        // Configure compliance data
        oracle.configureOracle(
            keccak256("KYC_STATUS"),
            IOracle.OracleType.CHAINLINK,
            address(0x3001), // Mock compliance oracle
            address(0x3002), // Mock Tellor
            0, // No deviation for compliance
            86400 // 24 hour heartbeat
        );
    }
    
    function configureGovernance() internal {
        // Set emergency contacts
        address[] memory emergencyContacts = new address[](3);
        emergencyContacts[0] = 0x1234567890123456789012345678901234567890;
        emergencyContacts[1] = 0x2345678901234567890123456789012345678901;
        emergencyContacts[2] = 0x3456789012345678901234567890123456789012;
        
        for (uint256 i = 0; i < emergencyContacts.length; i++) {
            governance.setEmergencyContact(emergencyContacts[i], true);
        }
        
        // Set authorized settlers
        address[] memory authorizedSettlers = new address[](5);
        authorizedSettlers[0] = 0x4567890123456789012345678901234567890123;
        authorizedSettlers[1] = 0x5678901234567890123456789012345678901234;
        authorizedSettlers[2] = 0x6789012345678901234567890123456789012345;
        authorizedSettlers[3] = 0x7890123456789012345678901234567890123456;
        authorizedSettlers[4] = 0x8901234567890123456789012345678901234567;
        
        for (uint256 i = 0; i < authorizedSettlers.length; i++) {
            settlementCoordinator.setAuthorizedSettler(authorizedSettlers[i], true);
        }
    }
    
    function getDeploymentAddresses() external view returns (
        address oracleAddress,
        address layerZeroBridgeAddress,
        address wormholeBridgeAddress,
        address settlementCoordinatorAddress,
        address governanceAddress
    ) {
        return (
            address(oracle),
            address(layerZeroBridge),
            address(wormholeBridge),
            address(settlementCoordinator),
            address(governance)
        );
    }
    
    function verifyDeployment() external view returns (bool) {
        return (
            address(oracle) != address(0) &&
            address(layerZeroBridge) != address(0) &&
            address(wormholeBridge) != address(0) &&
            address(settlementCoordinator) != address(0) &&
            address(governance) != address(0)
        );
    }
}
