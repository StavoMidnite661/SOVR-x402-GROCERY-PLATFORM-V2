// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "forge-std/Test.sol";
import "../oracles/Oracle.sol";
import "../bridges/LayerZeroBridge.sol";
import "../bridges/WormholeBridge.sol";
import "../settlement/SettlementCoordinator.sol";
import "../governance/CrossChainGovernance.sol";

/**
 * @title CrossChainOracleTest
 * @dev Comprehensive test suite for cross-chain oracle contracts
 */
contract CrossChainOracleTest is Test {
    // Test contracts
    Oracle public oracle;
    LayerZeroBridge public layerZeroBridge;
    WormholeBridge public wormholeBridge;
    SettlementCoordinator public settlementCoordinator;
    CrossChainGovernance public governance;
    
    // Test addresses
    address public owner1 = address(0x1);
    address public owner2 = address(0x2);
    address public owner3 = address(0x3);
    address public owner4 = address(0x4);
    address public owner5 = address(0x5);
    address public user = address(0x6);
    
    // Test data
    bytes32 public constant ETH_USD_QUERY_ID = keccak256("ETH/USD");
    bytes32 public constant BTC_USD_QUERY_ID = keccak256("BTC/USD");
    
    // Mock LayerZero endpoint
    address public constant MOCK_LAYERZERO_ENDPOINT = address(0x123);
    
    function setUp() public {
        // Deploy governance first
        address[] memory owners = new address[](3);
        owners[0] = owner1;
        owners[1] = owner2;
        owners[2] = owner3;
        
        governance = new CrossChainGovernance(
            owners,
            2,
            86400,
            address(0), // bridge - to be set later
            address(0), // oracle - to be set later
            address(0)  // settlement - to be set later
        );
        
        // Deploy oracle
        oracle = new Oracle(
            owners,
            2,
            86400
        );
        
        // Configure oracle for ETH/USD
        oracle.configureOracle(
            ETH_USD_QUERY_ID,
            IOracle.OracleType.CHAINLINK,
            address(0x1001), // mock Chainlink price feed
            address(0x1002), // mock Tellor oracle
            500000, // 5% max deviation
            3600    // 1 hour heartbeat
        );
        
        // Deploy LayerZero bridge
        layerZeroBridge = new LayerZeroBridge(
            owners,
            2,
            86400,
            MOCK_LAYERZERO_ENDPOINT,
            address(oracle)
        );
        
        // Deploy Wormhole bridge
        wormholeBridge = new WormholeBridge(
            owners,
            2,
            86400,
            address(0x2001), // mock Wormhole core
            address(oracle),
            1,
            10000
        );
        
        // Deploy settlement coordinator
        settlementCoordinator = new SettlementCoordinator(
            owners,
            2,
            86400,
            address(oracle)
        );
        
        // Set contract addresses in governance
        governance.setContractAddresses(
            address(layerZeroBridge),
            address(oracle),
            address(settlementCoordinator)
        );
        
        // Add supported chains to bridges
        layerZeroBridge.addSupportedChain(1, 101); // Ethereum
        layerZeroBridge.addSupportedChain(137, 109); // Polygon
        layerZeroBridge.addSupportedChain(42161, 110); // Arbitrum
        
        wormholeBridge.addSupportedChain(1, 2); // Ethereum
        wormholeBridge.addSupportedChain(137, 5); // Polygon
        wormholeBridge.addSupportedChain(42161, 23); // Arbitrum
    }
    
    // Oracle Tests
    function testOracleConfiguration() public {
        IOracle.OracleConfig memory config = oracle.getOracleConfig(ETH_USD_QUERY_ID);
        assertTrue(config.enabled);
        assertEq(config.maxDeviation, 500000);
        assertEq(config.heartbeat, 3600);
    }
    
    function testOracleDataUpdate() public {
        // Create oracle data
        IOracle.OracleData memory data = IOracle.OracleData({
            value: 2000 * 1e8, // $2000 with 8 decimals
            timestamp: block.timestamp,
            oracleType: IOracle.OracleType.CHAINLINK,
            queryId: ETH_USD_QUERY_ID,
            isValid: true
        });
        
        vm.prank(owner1);
        oracle.updateOracleData(ETH_USD_QUERY_ID, data);
        
        IOracle.OracleData memory retrievedData = oracle.getLatestData(ETH_USD_QUERY_ID);
        assertEq(retrievedData.value, data.value);
        assertTrue(retrievedData.isValid);
    }
    
    function testOracleCircuitBreaker() public {
        vm.prank(owner1);
        oracle.triggerCircuitBreaker(
            IOracle.OracleType.CHAINLINK,
            ETH_USD_QUERY_ID,
            "Testing circuit breaker"
        );
        
        bool isHealthy = oracle.isOracleHealthy(ETH_USD_QUERY_ID);
        assertFalse(isHealthy);
    }
    
    function testOracleBatchUpdate() public {
        bytes32[] memory queryIds = new bytes32[](2);
        IOracle.OracleData[] memory dataArray = new IOracle.OracleData[](2);
        
        queryIds[0] = ETH_USD_QUERY_ID;
        queryIds[1] = BTC_USD_QUERY_ID;
        
        for (uint256 i = 0; i < 2; i++) {
            dataArray[i] = IOracle.OracleData({
                value: (i == 0 ? 2000 : 40000) * 1e8,
                timestamp: block.timestamp,
                oracleType: IOracle.OracleType.CHAINLINK,
                queryId: queryIds[i],
                isValid: true
            });
        }
        
        vm.prank(owner1);
        oracle.batchUpdateOracleData(queryIds, dataArray);
        
        for (uint256 i = 0; i < 2; i++) {
            IOracle.OracleData memory retrievedData = oracle.getLatestData(queryIds[i]);
            assertEq(retrievedData.value, dataArray[i].value);
        }
    }
    
    // Bridge Tests
    function testLayerZeroBridgeInitiate() public {
        vm.startPrank(user);
        
        bytes32 hashLock = keccak256("secret_hash");
        bytes memory payload = abi.encode("test_payload");
        
        uint256 bridgeId = layerZeroBridge.initiateBridge(
            address(0x7), // to
            1e18, // amount
            137, // Polygon
            hashLock,
            payload
        );
        
        IBridge.BridgeRequest memory request = layerZeroBridge.getBridgeRequest(bridgeId);
        assertEq(request.from, user);
        assertEq(request.amount, 1e18);
        assertEq(request.chainId, 137);
        assertEq(uint256(request.status), uint256(IBridge.BridgeStatus.PENDING));
        
        vm.stopPrank();
    }
    
    function testLayerZeroBridgeComplete() public {
        // Initiate bridge first
        uint256 bridgeId = initiateTestBridge();
        
        // Complete bridge
        bytes32 hashLock = keccak256("secret_hash");
        bytes memory signature = createSignature(bridgeId);
        
        vm.prank(owner1);
        layerZeroBridge.completeBridge(bridgeId, hashLock, signature);
        
        IBridge.BridgeRequest memory request = layerZeroBridge.getBridgeRequest(bridgeId);
        assertEq(uint256(request.status), uint256(IBridge.BridgeStatus.COMPLETED));
    }
    
    function testLayerZeroBridgeCancel() public {
        uint256 bridgeId = initiateTestBridge();
        
        vm.prank(user);
        layerZeroBridge.cancelBridge(bridgeId);
        
        IBridge.BridgeRequest memory request = layerZeroBridge.getBridgeRequest(bridgeId);
        assertEq(uint256(request.status), uint256(IBridge.BridgeStatus.CANCELLED));
    }
    
    function testWormholeBridgeInitiate() public {
        vm.startPrank(user);
        
        bytes32 hashLock = keccak256("wormhole_hash");
        bytes memory payload = abi.encode("wormhole_payload");
        
        uint256 bridgeId = wormholeBridge.initiateBridge(
            address(0x8),
            2e18,
            137,
            hashLock,
            payload
        );
        
        IBridge.BridgeRequest memory request = wormholeBridge.getBridgeRequest(bridgeId);
        assertEq(request.from, user);
        assertEq(request.amount, 2e18 - 5000000000000000 - 10000000000000000); // After fees
        assertEq(request.chainId, 137);
        
        vm.stopPrank();
    }
    
    // Settlement Tests
    function testSettlementInitiate() public {
        // Add user as authorized settler
        vm.prank(owner1);
        settlementCoordinator.setAuthorizedSettler(user, true);
        
        uint256[] memory chainIds = new uint256[](3);
        chainIds[0] = 1; // Ethereum
        chainIds[1] = 137; // Polygon
        chainIds[2] = 42161; // Arbitrum
        
        vm.prank(user);
        uint256 settlementId = settlementCoordinator.initiateSettlement(
            address(0x9),
            5e18,
            chainIds,
            "Cross-chain settlement test"
        );
        
        ISettlement.SettlementRequest memory request = settlementCoordinator.getSettlement(settlementId);
        assertEq(request.from, user);
        assertEq(request.amount, 5e18);
        assertEq(request.chainIds.length, 3);
        assertEq(uint256(request.status), uint256(ISettlement.SettlementStatus.INITIATED));
    }
    
    function testSettlementChainReport() public {
        uint256 settlementId = initiateTestSettlement();
        
        // Report chain settlement
        bytes32 txHash = keccak256("chain_transaction_hash");
        
        vm.prank(user);
        settlementCoordinator.reportChainSettlement(
            settlementId,
            1, // Ethereum
            txHash,
            5e18
        );
        
        ISettlement.ChainSettlement[] memory chainSettlements = settlementCoordinator.getChainSettlements(settlementId);
        assertEq(chainSettlements.length, 1);
        assertTrue(chainSettlements[0].completed);
    }
    
    function testSettlementValidation() public {
        uint256 settlementId = initiateTestSettlement();
        
        // Report chain settlements
        reportChainSettlements(settlementId);
        
        // Validate settlement
        vm.prank(user);
        ISettlement.ValidationResult memory result = settlementCoordinator.validateSettlement(settlementId);
        
        ISettlement.SettlementRequest memory request = settlementCoordinator.getSettlement(settlementId);
        assertEq(uint256(request.status), uint256(ISettlement.SettlementStatus.VALIDATION));
    }
    
    // Governance Tests
    function testProposalCreation() public {
        vm.prank(owner1);
        uint256 proposalId = governance.createProposal(
            "parameter_change",
            address(oracle),
            abi.encodeWithSignature("updateCircuitBreakerCooldown(uint256)", 1800),
            "Update circuit breaker cooldown"
        );
        
        assertEq(proposalId, 0);
    }
    
    function testVoting() public {
        uint256 proposalId = createTestProposal();
        
        // Vote from owner1
        vm.prank(owner1);
        governance.castVote(proposalId, 1, 1); // Support = yes, weight = 1
        
        // Vote from owner2
        vm.prank(owner2);
        governance.castVote(proposalId, 1, 1); // Support = yes, weight = 1
        
        // Check proposal status
        (,,,, uint256 votesFor, uint256 votesAgainst,) = governance.getProposalStatus(proposalId);
        assertEq(votesFor, 2);
        assertEq(votesAgainst, 0);
    }
    
    function testEmergencyAction() public {
        // Set user as emergency contact
        vm.prank(owner1);
        governance.setEmergencyContact(user, true);
        
        // Trigger emergency action
        vm.prank(user);
        governance.emergencyAction(
            "circuit_breaker",
            address(0),
            "",
            "Test emergency action"
        );
        
        assertTrue(governance.emergencyMode());
    }
    
    function testCircuitBreakerCheck() public {
        (bool isValid, string memory reason) = governance.checkRiskParameters(1e18, 1);
        assertTrue(isValid);
        assertEq(bytes(reason).length, 0);
    }
    
    // Integration Tests
    function testEndToEndBridgeFlow() public {
        // 1. Update oracle data
        updateOracleData();
        
        // 2. Initiate bridge
        uint256 bridgeId = initiateTestBridge();
        
        // 3. Complete bridge
        completeBridge(bridgeId);
        
        // Verify final state
        IBridge.BridgeRequest memory request = layerZeroBridge.getBridgeRequest(bridgeId);
        assertEq(uint256(request.status), uint256(IBridge.BridgeStatus.COMPLETED));
    }
    
    function testEndToEndSettlementFlow() public {
        // 1. Update oracle data
        updateOracleData();
        
        // 2. Initiate settlement
        uint256 settlementId = initiateTestSettlement();
        
        // 3. Report chain settlements
        reportChainSettlements(settlementId);
        
        // 4. Validate settlement
        vm.prank(user);
        settlementCoordinator.validateSettlement(settlementId);
        
        // 5. Finalize settlement
        vm.prank(user);
        settlementCoordinator.finalizeSettlement(settlementId);
        
        // Verify final state
        ISettlement.SettlementRequest memory request = settlementCoordinator.getSettlement(settlementId);
        assertEq(uint256(request.status), uint256(ISettlement.SettlementStatus.FINALIZED));
    }
    
    // Helper Functions
    function initiateTestBridge() internal returns (uint256) {
        vm.startPrank(user);
        return layerZeroBridge.initiateBridge(
            address(0x7),
            1e18,
            137,
            keccak256("secret_hash"),
            "test_payload"
        );
    }
    
    function completeBridge(uint256 bridgeId) internal {
        vm.prank(owner1);
        layerZeroBridge.completeBridge(
            bridgeId,
            keccak256("secret_hash"),
            createSignature(bridgeId)
        );
    }
    
    function initiateTestSettlement() internal returns (uint256) {
        vm.startPrank(owner1);
        settlementCoordinator.setAuthorizedSettler(user, true);
        vm.stopPrank();
        
        uint256[] memory chainIds = new uint256[](3);
        chainIds[0] = 1;
        chainIds[1] = 137;
        chainIds[2] = 42161;
        
        vm.startPrank(user);
        return settlementCoordinator.initiateSettlement(
            address(0x9),
            5e18,
            chainIds,
            "Test settlement"
        );
    }
    
    function reportChainSettlements(uint256 settlementId) internal {
        bytes32[] memory txHashes = new bytes32[](3);
        txHashes[0] = keccak256("eth_tx");
        txHashes[1] = keccak256("polygon_tx");
        txHashes[2] = keccak256("arbitrum_tx");
        
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(user);
            settlementCoordinator.reportChainSettlement(
                settlementId,
                i + 1,
                txHashes[i],
                5e18
            );
        }
    }
    
    function updateOracleData() internal {
        IOracle.OracleData memory data = IOracle.OracleData({
            value: 2000 * 1e8,
            timestamp: block.timestamp,
            oracleType: IOracle.OracleType.CHAINLINK,
            queryId: ETH_USD_QUERY_ID,
            isValid: true
        });
        
        vm.prank(owner1);
        oracle.updateOracleData(ETH_USD_QUERY_ID, data);
    }
    
    function createTestProposal() internal returns (uint256) {
        vm.prank(owner1);
        return governance.createProposal(
            "test_proposal",
            address(oracle),
            abi.encodeWithSignature("updateOracleData(bytes32,(uint256,uint256,uint8,bytes32,bool))", ETH_USD_QUERY_ID),
            "Test proposal"
        );
    }
    
    function createSignature(uint256 bridgeId) internal pure returns (bytes memory) {
        bytes32 messageHash = keccak256(abi.encodePacked(bridgeId, address(0x7), 1e18));
        bytes32 ethSignedMessageHash = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", messageHash)
        );
        
        (bytes32 r, bytes32 s, uint8 v) = vm.sign(1, ethSignedMessageHash);
        return abi.encodePacked(r, s, v);
    }
}
