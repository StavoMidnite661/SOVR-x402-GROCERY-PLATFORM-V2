// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

import "./interfaces/IBridge.sol";

/**
 * @title ISettlementOrchestrator
 * @dev Interface for settlement orchestration with event-driven workflows
 */
interface ISettlementOrchestrator {
    enum SettlementStatus {
        INITIATED,
        GATE_CHECKS,
        PROOF_VERIFIED,
        SETTLED,
        FAILED,
        REVERTED
    }
    
    enum GateType {
        COMPLIANCE_CHECK,
        ORACLE_VERIFICATION,
        BRIDGE_VERIFICATION,
        MANUAL_REVIEW
    }
    
    struct SettlementRequest {
        bytes32 idempotencyKey;
        address initiator;
        address from;
        address to;
        uint256 amount;
        uint256 sourceChainId;
        uint256 destinationChainId;
        SettlementStatus status;
        uint256 timestamp;
        string metadata;
        bytes proof;
        bool complianceApproved;
        bytes32 proofHash;
        uint256 confirmations;
    }
    
    struct GateResult {
        GateType gateType;
        bool approved;
        string reason;
        address validator;
        uint256 timestamp;
        bytes signature;
    }
    
    event SettlementInitiated(
        bytes32 indexed idempotencyKey,
        address indexed initiator,
        address indexed from,
        address to,
        uint256 amount,
        uint256 sourceChainId,
        uint256 destinationChainId
    );
    
    event GateCheckCompleted(
        bytes32 indexed idempotencyKey,
        GateType indexed gateType,
        bool approved,
        address indexed validator,
        string reason
    );
    
    event ProofVerified(
        bytes32 indexed idempotencyKey,
        bytes32 indexed proofHash,
        uint256 indexed chainId,
        uint256 confirmations
    );
    
    event SettlementExecuted(
        bytes32 indexed idempotencyKey,
        SettlementStatus indexed status,
        uint256 gasUsed,
        bool success
    );
    
    event SettlementReverted(
        bytes32 indexed idempotencyKey,
        string reason,
        address indexed validator
    );
    
    function initiateSettlement(
        bytes32 idempotencyKey,
        address from,
        address to,
        uint256 amount,
        uint256 destinationChainId,
        bytes calldata metadata
    ) external returns (bytes32 settlementId);
    
    function executeSettlement(
        bytes32 idempotencyKey,
        bytes calldata proof,
        GateResult[] calldata gateResults
    ) external;
    
    function revertSettlement(
        bytes32 idempotencyKey,
        string calldata reason,
        bytes calldata signature
    ) external;
    
    function getSettlement(bytes32 idempotencyKey) external view returns (SettlementRequest memory);
    
    function isSettlementProcessed(bytes32 idempotencyKey) external view returns (bool);
}

/**
 * @title SettlementOrchestrator
 * @dev Event-driven settlement orchestration with compliance gates and proof verification
 */
contract SettlementOrchestrator is ISettlementOrchestrator, AccessControl, ReentrancyGuard, Pausable {
    using EnumerableSet for EnumerableSet.AddressSet;
    using ECDSA for bytes32;
    
    // Constants
    bytes32 public constant ORCHESTRATOR_ROLE = keccak256("ORCHESTRATOR_ROLE");
    bytes32 public constant COMPLIANCE_ROLE = keccak256("COMPLIANCE_ROLE");
    bytes32 public constant SETTLEMENT_OPERATOR_ROLE = keccak256("SETTLEMENT_OPERATOR_ROLE");
    
    // Settlement tracking
    mapping(bytes32 => SettlementRequest) public settlements;
    mapping(bytes32 => mapping(GateType => GateResult)) public gateResults;
    mapping(bytes32 => bool) public processedIdempotencyKeys;
    
    // Settlement limits and parameters
    uint256 public minSettlementAmount;
    uint256 public maxSettlementAmount;
    uint256 public requiredConfirmations;
    mapping(uint256 => uint256) public chainMaxAmount;
    
    // Configuration
    mapping(address => bool) public authorizedBridges;
    mapping(address => bool) public authorizedOracles;
    mapping(address => bool) public authorizedComplianceServices;
    
    // Metrics
    uint256 public totalSettlements;
    uint256 public successfulSettlements;
    uint256 public failedSettlements;
    uint256 public revertedSettlements;
    
    // Circuit breaker
    bool public circuitBreakerActive;
    uint256 public circuitBreakerThreshold;
    mapping(bytes32 => bool) public circuitBreakerTriggers;
    
    constructor(
        uint256 minAmount_,
        uint256 maxAmount_,
        uint256 confirmations_
    ) {
        _setupRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _setupRole(ORCHESTRATOR_ROLE, msg.sender);
        _setupRole(COMPLIANCE_ROLE, msg.sender);
        _setupRole(SETTLEMENT_OPERATOR_ROLE, msg.sender);
        
        minSettlementAmount = minAmount_;
        maxSettlementAmount = maxAmount_;
        requiredConfirmations = confirmations_;
        circuitBreakerThreshold = 5; // Number of failures to trigger circuit breaker
    }
    
    /**
     * @dev Initiate a new settlement request
     * @param idempotencyKey Unique key to prevent duplicate settlements
     * @param from Source address
     * @param to Destination address
     * @param amount Settlement amount
     * @param destinationChainId Target chain ID
     * @param metadata Additional metadata
     * @return settlementId Unique settlement identifier
     */
    function initiateSettlement(
        bytes32 idempotencyKey,
        address from,
        address to,
        uint256 amount,
        uint256 destinationChainId,
        bytes calldata metadata
    ) external override nonReentrant whenNotPaused returns (bytes32 settlementId) {
        require(idempotencyKey != bytes32(0), "Settlement: Invalid idempotency key");
        require(!processedIdempotencyKeys[idempotencyKey], "Settlement: Duplicate request");
        require(amount >= minSettlementAmount, "Settlement: Amount below minimum");
        require(amount <= maxSettlementAmount, "Settlement: Amount above maximum");
        require(amount <= chainMaxAmount[destinationChainId], "Settlement: Amount above chain limit");
        require(!circuitBreakerActive, "Settlement: Circuit breaker active");
        
        processedIdempotencyKeys[idempotencyKey] = true;
        
        settlementId = keccak256(abi.encodePacked(
            idempotencyKey,
            from,
            to,
            amount,
            destinationChainId,
            block.timestamp
        ));
        
        settlements[idempotencyKey] = SettlementRequest({
            idempotencyKey: idempotencyKey,
            initiator: msg.sender,
            from: from,
            to: to,
            amount: amount,
            sourceChainId: block.chainid,
            destinationChainId: destinationChainId,
            status: SettlementStatus.INITIATED,
            timestamp: block.timestamp,
            metadata: string(metadata),
            proof: new bytes(0),
            complianceApproved: false,
            proofHash: bytes32(0),
            confirmations: 0
        });
        
        totalSettlements++;
        
        emit SettlementInitiated(
            idempotencyKey,
            msg.sender,
            from,
            to,
            amount,
            block.chainid,
            destinationChainId
        );
        
        // Transition to gate checks phase
        _transitionToGateChecks(idempotencyKey);
    }
    
    /**
     * @dev Execute settlement after all gates are verified
     * @param idempotencyKey Settlement idempotency key
     * @param proof Cross-chain proof data
     * @param gateResults Results from all compliance and verification gates
     */
    function executeSettlement(
        bytes32 idempotencyKey,
        bytes calldata proof,
        GateResult[] calldata gateResults
    ) external override nonReentrant whenNotPaused onlyRole(ORCHESTRATOR_ROLE) {
        SettlementRequest storage request = settlements[idempotencyKey];
        require(request.status == SettlementStatus.PROOF_VERIFIED, "Settlement: Wrong status");
        require(request.proofHash != bytes32(0), "Settlement: No proof available");
        
        // Verify all gate results
        bool allGatesApproved = _verifyGateResults(idempotencyKey, gateResults);
        if (!allGatesApproved) {
            _revertSettlement(idempotencyKey, "Gate verification failed", msg.sender);
            return;
        }
        
        // Execute settlement logic (would integrate with bridge contracts)
        uint256 gasStart = gasleft();
        bool success = true;
        
        try this._executeSettlementLogic(idempotencyKey, proof) {
            // Settlement executed successfully
        } catch Error(string memory reason) {
            success = false;
            failedSettlements++;
            _revertSettlement(idempotencyKey, reason, msg.sender);
        }
        
        request.status = success ? SettlementStatus.SETTLED : SettlementStatus.FAILED;
        
        uint256 gasUsed = gasStart - gasleft();
        successfulSettlements += success ? 1 : 0;
        
        emit SettlementExecuted(idempotencyKey, request.status, gasUsed, success);
    }
    
    /**
     * @dev Revert a settlement (emergency function)
     */
    function revertSettlement(
        bytes32 idempotencyKey,
        string calldata reason,
        bytes calldata signature
    ) external override nonReentrant whenNotPaused {
        address signer = keccak256(abi.encodePacked(reason, block.chainid)).recover(signature);
        require(hasRole(COMPLIANCE_ROLE, signer), "Settlement: Unauthorized revert");
        
        _revertSettlement(idempotencyKey, reason, signer);
    }
    
    /**
     * @dev Internal settlement execution logic
     * @param idempotencyKey Settlement identifier
     * @param proof Cross-chain proof
     */
    function _executeSettlementLogic(bytes32 idempotencyKey, bytes calldata proof) external {
        SettlementRequest storage request = settlements[idempotencyKey];
        
        // Here we would integrate with:
        // 1. Bridge contracts to execute cross-chain transfer
        // 2. Token contracts to update balances
        // 3. Emit final settlement events
        
        // Placeholder implementation
        require(proof.length > 0, "Settlement: Invalid proof");
        
        // Simulate successful execution
        request.complianceApproved = true;
    }
    
    /**
     * @dev Transition settlement to gate checks phase
     */
    function _transitionToGateChecks(bytes32 idempotencyKey) internal {
        SettlementRequest storage request = settlements[idempotencyKey];
        request.status = SettlementStatus.GATE_CHECKS;
        
        // Start compliance gate checks
        _performComplianceChecks(idempotencyKey);
        _verifyBridgeAvailability(idempotencyKey);
    }
    
    /**
     * @dev Perform compliance gate checks
     */
    function _performComplianceChecks(bytes32 idempotencyKey) internal {
        SettlementRequest storage request = settlements[idempotencyKey];
        
        // Here we would integrate with ComplianceValidator
        // For now, we'll simulate approval
        bool complianceApproved = true;
        
        request.complianceApproved = complianceApproved;
        
        GateResult memory result = GateResult({
            gateType: GateType.COMPLIANCE_CHECK,
            approved: complianceApproved,
            reason: complianceApproved ? "Compliance check passed" : "Compliance check failed",
            validator: address(this),
            timestamp: block.timestamp,
            signature: ""
        });
        
        gateResults[idempotencyKey][GateType.COMPLIANCE_CHECK] = result;
        
        emit GateCheckCompleted(
            idempotencyKey,
            GateType.COMPLIANCE_CHECK,
            complianceApproved,
            address(this),
            result.reason
        );
    }
    
    /**
     * @dev Verify bridge availability
     */
    function _verifyBridgeAvailability(bytes32 idempotencyKey) internal {
        SettlementRequest storage request = settlements[idempotencyKey];
        
        // Check if destination chain is supported
        if (chainMaxAmount[request.destinationChainId] == 0) {
            _revertSettlement(idempotencyKey, "Unsupported destination chain", msg.sender);
            return;
        }
        
        GateResult memory result = GateResult({
            gateType: GateType.BRIDGE_VERIFICATION,
            approved: true,
            reason: "Bridge verification passed",
            validator: address(this),
            timestamp: block.timestamp,
            signature: ""
        });
        
        gateResults[idempotencyKey][GateType.BRIDGE_VERIFICATION] = result;
        
        emit GateCheckCompleted(
            idempotencyKey,
            GateType.BRIDGE_VERIFICATION,
            true,
            address(this),
            result.reason
        );
    }
    
    /**
     * @dev Verify all gate results
     */
    function _verifyGateResults(bytes32 idempotencyKey, GateResult[] calldata gateResults_) internal pure returns (bool) {
        for (uint256 i = 0; i < gateResults_.length; i++) {
            if (!gateResults_[i].approved) {
                return false;
            }
        }
        return true;
    }
    
    /**
     * @dev Revert settlement with reason
     */
    function _revertSettlement(bytes32 idempotencyKey, string memory reason, address validator) internal {
        SettlementRequest storage request = settlements[idempotencyKey];
        request.status = SettlementStatus.REVERTED;
        revertedSettlements++;
        
        // Update circuit breaker logic
        _updateCircuitBreaker(idempotencyKey);
        
        emit SettlementReverted(idempotencyKey, reason, validator);
    }
    
    /**
     * @dev Update circuit breaker state
     */
    function _updateCircuitBreaker(bytes32 idempotencyKey) internal {
        circuitBreakerTriggers[idempotencyKey] = true;
        
        uint256 recentFailures = 0;
        // In production, would track recent failures over time window
        
        if (recentFailures >= circuitBreakerThreshold) {
            circuitBreakerActive = true;
        }
    }
    
    // Administrative functions
    
    function setSettlementLimits(
        uint256 minAmount,
        uint256 maxAmount,
        uint256 confirmations
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(minAmount < maxAmount, "Settlement: Invalid limits");
        minSettlementAmount = minAmount;
        maxSettlementAmount = maxAmount;
        requiredConfirmations = confirmations;
    }
    
    function setChainLimit(uint256 chainId, uint256 maxAmount) 
        external onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        chainMaxAmount[chainId] = maxAmount;
    }
    
    function addAuthorizedBridge(address bridge) 
        external onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        authorizedBridges[bridge] = true;
    }
    
    function removeAuthorizedBridge(address bridge) 
        external onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        authorizedBridges[bridge] = false;
    }
    
    function resetCircuitBreaker() external onlyRole(DEFAULT_ADMIN_ROLE) {
        circuitBreakerActive = false;
    }
    
    function pause(string calldata reason) external onlyRole(ORCHESTRATOR_ROLE) {
        _pause();
    }
    
    function unpause(string calldata reason) external onlyRole(ORCHESTRATOR_ROLE) {
        _unpause();
    }
    
    // View functions
    
    function getSettlement(bytes32 idempotencyKey) 
        external view override returns (SettlementRequest memory) 
    {
        return settlements[idempotencyKey];
    }
    
    function isSettlementProcessed(bytes32 idempotencyKey) 
        external view override returns (bool) 
    {
        return processedIdempotencyKeys[idempotencyKey];
    }
    
    function getGateResult(bytes32 idempotencyKey, GateType gateType) 
        external view returns (GateResult memory) 
    {
        return gateResults[idempotencyKey][gateType];
    }
    
    function getSettlementMetrics() external view returns (
        uint256 total,
        uint256 successful,
        uint256 failed,
        uint256 reverted
    ) {
        return (totalSettlements, successfulSettlements, failedSettlements, revertedSettlements);
    }
    
    function isBridgeAuthorized(address bridge) external view returns (bool) {
        return authorizedBridges[bridge];
    }
    
    function getChainLimit(uint256 chainId) external view returns (uint256) {
        return chainMaxAmount[chainId];
    }
}
