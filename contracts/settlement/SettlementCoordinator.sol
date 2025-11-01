// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "../interfaces/ISettlement.sol";
import "./MultiSigBase.sol";
import "../oracles/Oracle.sol";

/**
 * @title SettlementCoordinator
 * @dev Multi-chain settlement coordination contract
 */
contract SettlementCoordinator is ISettlement, MultiSigBase {
    using SafeMath for uint256;
    
    // Settlement state
    mapping(uint256 => SettlementRequest) public settlements;
    mapping(uint256 => ChainSettlement[]) public settlementChains;
    uint256 public settlementCount;
    
    // Configuration
    uint256 public constant SETTLEMENT_TIMEOUT = 3600; // 1 hour
    uint256 public constant MIN_CHAIN_CONFIRMATIONS = 2;
    uint256 public constant VALIDATION_THRESHOLD = 8000; // 80%
    
    Oracle public oracleContract;
    mapping(bytes32 => bool) public validatedTransactions;
    mapping(address => bool) public authorizedSettlers;
    
    // Validation statistics
    mapping(bytes32 => uint256) public transactionValidationCount;
    mapping(bytes32 => uint256) public transactionValidationAmount;
    
    event SettlementValidated(
        uint256 indexed settlementId,
        uint256 indexed chainId,
        bytes32 transactionHash,
        bool valid,
        uint256 confidence
    );
    
    event AuthorizationUpdated(
        address indexed settler,
        bool authorized
    );
    
    struct SettlementValidation {
        address validator;
        bool valid;
        uint256 timestamp;
        string reason;
    }
    
    mapping(uint256 => mapping(uint256 => SettlementValidation[])) public settlementValidations;
    
    modifier onlyAuthorizedSettler() {
        require(isOwner[msg.sender] || authorizedSettlers[msg.sender], "Not authorized");
        _;
    }
    
    modifier validSettlement(uint256 _id) {
        require(_id < settlementCount, "Invalid settlement");
        _;
    }
    
    constructor(
        address[] memory _owners,
        uint256 _requiredConfirmations,
        uint256 _maxDelay,
        address _oracle
    ) MultiSigBase(_owners, _requiredConfirmations, _maxDelay) {
        oracleContract = Oracle(_oracle);
    }
    
    function initiateSettlement(
        address _to,
        uint256 _amount,
        uint256[] memory _chainIds,
        bytes memory _metadata
    ) 
        external 
        override 
        onlyAuthorizedSettler 
        returns (uint256) 
    {
        require(_to != address(0), "Invalid recipient");
        require(_amount > 0, "Invalid amount");
        require(_chainIds.length >= MIN_CHAIN_CONFIRMATIONS, "Insufficient chains");
        require(_chainIds.length <= 10, "Too many chains");
        
        // Validate all chains are supported
        for (uint256 i = 0; i < _chainIds.length; i++) {
            uint256 chainId = _chainIds[i];
            require(oracleContract.isOracleHealthy(keccak256(abi.encodePacked("settlement", chainId))), 
                    "Oracle unhealthy for chain");
        }
        
        uint256 id = settlementCount++;
        
        settlements[id] = SettlementRequest({
            id: id,
            from: msg.sender,
            to: _to,
            amount: _amount,
            chainIds: _chainIds,
            transactionHashes: new bytes32[](_chainIds.length),
            status: SettlementStatus.INITIATED,
            timestamp: block.timestamp,
            metadata: _metadata
        });
        
        emit SettlementInitiated(id, msg.sender, _chainIds);
        
        return id;
    }
    
    function reportChainSettlement(
        uint256 _settlementId,
        uint256 _chainId,
        bytes32 _transactionHash,
        uint256 _amount
    ) 
        external 
        override 
        onlyAuthorizedSettler 
        validSettlement(_settlementId) 
    {
        SettlementRequest storage settlement = settlements[_settlementId];
        
        require(settlement.status == SettlementStatus.INITIATED, 
                "Invalid settlement status");
        require(!isSettlementTimeout(_settlementId), "Settlement timeout");
        
        // Find chain index
        uint256 chainIndex = getChainIndex(_settlementId, _chainId);
        require(chainIndex < settlement.chainIds.length, "Chain not part of settlement");
        
        // Validate transaction hash uniqueness
        require(!isTransactionReported(_settlementId, _transactionHash), 
                "Transaction already reported");
        
        // Validate amount
        require(_amount == settlement.amount, "Amount mismatch");
        
        // Validate oracle health for the chain
        require(oracleContract.isOracleHealthy(
            keccak256(abi.encodePacked("validation", _chainId, _transactionHash))
        ), "Oracle unhealthy");
        
        // Add chain settlement
        ChainSettlement memory chainSettlement = ChainSettlement({
            chainId: _chainId,
            transactionHash: _transactionHash,
            amount: _amount,
            completed: true,
            timestamp: block.timestamp
        });
        
        settlementChains[_settlementId].push(chainSettlement);
        settlement.transactionHashes[chainIndex] = _transactionHash;
        
        // Update validation statistics
        bytes32 txKey = keccak256(abi.encodePacked(_chainId, _transactionHash));
        transactionValidationCount[txKey]++;
        transactionValidationAmount[txKey] += _amount;
        
        emit ChainSettlementCompleted(_settlementId, _chainId, _transactionHash);
        
        // Check if we can validate the settlement
        checkSettlementValidation(_settlementId);
    }
    
    function validateSettlement(uint256 _settlementId) 
        external 
        override 
        onlyAuthorizedSettler 
        validSettlement(_settlementId) 
        returns (ValidationResult memory) 
    {
        SettlementRequest storage settlement = settlements[_settlementId];
        
        if (isSettlementTimeout(_settlementId)) {
            settlement.status = SettlementStatus.FAILED;
            emit SettlementFailed(_settlementId, "Timeout");
            return ValidationResult({
                valid: false,
                reason: "Timeout",
                confidence: 0
            });
        }
        
        uint256 completedChains = getCompletedChainCount(_settlementId);
        
        if (completedChains < MIN_CHAIN_CONFIRMATIONS) {
            return ValidationResult({
                valid: false,
                reason: "Insufficient confirmations",
                confidence: (completedChains * 10000) / settlement.chainIds.length
            });
        }
        
        // Perform validation
        ValidationResult memory result = performValidation(_settlementId);
        
        // Store validation result
        SettlementValidation memory validation = SettlementValidation({
            validator: msg.sender,
            valid: result.valid,
            timestamp: block.timestamp,
            reason: result.reason
        });
        
        settlementValidations[_settlementId][0].push(validation);
        
        emit SettlementValidated(
            _settlementId,
            0,
            bytes32(0),
            result.valid,
            result.confidence
        );
        
        return result;
    }
    
    function finalizeSettlement(uint256 _settlementId) 
        external 
        override 
        validSettlement(_settlementId) 
    {
        SettlementRequest storage settlement = settlements[_settlementId];
        
        require(settlement.status == SettlementStatus.VALIDATION, 
                "Not in validation status");
        
        ValidationResult memory result = performValidation(_settlementId);
        require(result.valid && result.confidence >= VALIDATION_THRESHOLD, 
                "Validation failed");
        
        settlement.status = SettlementStatus.FINALIZED;
        
        // Transfer funds to recipient
        // transfer(settlement.to, settlement.amount);
        
        emit SettlementFinalized(_settlementId, settlement.to);
    }
    
    function getSettlement(uint256 _id) 
        external 
        view 
        override 
        returns (SettlementRequest memory) 
    {
        return settlements[_id];
    }
    
    function getChainSettlements(uint256 _id) 
        external 
        view 
        override 
        returns (ChainSettlement[] memory) 
    {
        return settlementChains[_id];
    }
    
    function checkSettlementValidation(uint256 _settlementId) internal {
        SettlementRequest storage settlement = settlements[_settlementId];
        
        uint256 completedChains = getCompletedChainCount(_settlementId);
        
        if (completedChains >= MIN_CHAIN_CONFIRMATIONS) {
            settlement.status = SettlementStatus.VALIDATION;
        }
    }
    
    function performValidation(uint256 _settlementId) 
        internal 
        view 
        returns (ValidationResult memory) 
    {
        SettlementRequest storage settlement = settlements[_settlementId];
        ChainSettlement[] memory chainSettlements = settlementChains[_settlementId];
        
        uint256 validChains = 0;
        uint256 totalAmount = 0;
        
        for (uint256 i = 0; i < chainSettlements.length; i++) {
            ChainSettlement memory cs = chainSettlements[i];
            
            if (cs.completed) {
                totalAmount += cs.amount;
                
                // Check if transaction is validated
                bytes32 txKey = keccak256(abi.encodePacked(cs.chainId, cs.transactionHash));
                if (validatedTransactions[txKey]) {
                    validChains++;
                } else if (transactionValidationCount[txKey] >= MIN_CHAIN_CONFIRMATIONS) {
                    // Mark as validated based on multiple confirmations
                    validChains++;
                }
            }
        }
        
        uint256 confidence = (validChains * 10000) / settlement.chainIds.length;
        bool isValid = (confidence >= VALIDATION_THRESHOLD && 
                       totalAmount == settlement.amount * validChains);
        
        return ValidationResult({
            valid: isValid,
            reason: isValid ? "Validation successful" : "Validation failed",
            confidence: confidence
        });
    }
    
    function isSettlementTimeout(uint256 _settlementId) internal view returns (bool) {
        return block.timestamp >= settlements[_settlementId].timestamp + SETTLEMENT_TIMEOUT;
    }
    
    function getChainIndex(uint256 _settlementId, uint256 _chainId) 
        internal 
        view 
        returns (uint256) 
    {
        uint256[] memory chainIds = settlements[_settlementId].chainIds;
        for (uint256 i = 0; i < chainIds.length; i++) {
            if (chainIds[i] == _chainId) {
                return i;
            }
        }
        return type(uint256).max; // Not found
    }
    
    function isTransactionReported(
        uint256 _settlementId,
        bytes32 _transactionHash
    ) internal view returns (bool) {
        ChainSettlement[] memory chainSettlements = settlementChains[_settlementId];
        for (uint256 i = 0; i < chainSettlements.length; i++) {
            if (chainSettlements[i].transactionHash == _transactionHash) {
                return true;
            }
        }
        return false;
    }
    
    function getCompletedChainCount(uint256 _settlementId) 
        internal 
        view 
        returns (uint256) 
    {
        ChainSettlement[] memory chainSettlements = settlementChains[_settlementId];
        uint256 completed = 0;
        for (uint256 i = 0; i < chainSettlements.length; i++) {
            if (chainSettlements[i].completed) {
                completed++;
            }
        }
        return completed;
    }
    
    function validateTransaction(
        uint256 _chainId,
        bytes32 _transactionHash,
        bool _isValid,
        string memory _reason
    ) external onlyAuthorizedSettler {
        bytes32 txKey = keccak256(abi.encodePacked(_chainId, _transactionHash));
        validatedTransactions[txKey] = _isValid;
        
        if (!_isValid) {
            // Mark chain settlement as failed
            // This would need to be implemented based on specific requirements
        }
    }
    
    function setAuthorizedSettler(address _settler, bool _authorized) 
        external 
        onlyOwner 
    {
        authorizedSettlers[_settler] = _authorized;
        emit AuthorizationUpdated(_settler, _authorized);
    }
    
    function updateSettlementTimeout(uint256 _newTimeout) 
        external 
        onlyOwner 
        checkDelay(_newTimeout) 
    {
        SETTLEMENT_TIMEOUT = _newTimeout;
    }
    
    function updateValidationThreshold(uint256 _newThreshold) 
        external 
        onlyOwner 
    {
        require(_newThreshold >= 5000 && _newThreshold <= 10000, "Invalid threshold");
        VALIDATION_THRESHOLD = _newThreshold;
    }
    
    function updateMinChainConfirmations(uint256 _newMin) 
        external 
        onlyOwner 
    {
        require(_newMin >= 1 && _newMin <= 10, "Invalid min confirmations");
        MIN_CHAIN_CONFIRMATIONS = _newMin;
    }
    
    function getSettlementStatus(uint256 _settlementId) 
        external 
        view 
        returns (SettlementStatus status, uint256 progress) 
    {
        SettlementRequest storage settlement = settlements[_settlementId];
        status = settlement.status;
        
        uint256 completed = getCompletedChainCount(_settlementId);
        progress = (completed * 100) / settlement.chainIds.length;
    }
    
    function batchValidateTransaction(
        uint256[] memory _chainIds,
        bytes32[] memory _transactionHashes,
        bool[] memory _isValid
    ) external onlyAuthorizedSettler {
        require(_chainIds.length == _transactionHashes.length, "Array length mismatch");
        require(_chainIds.length == _isValid.length, "Array length mismatch");
        
        for (uint256 i = 0; i < _chainIds.length; i++) {
            bytes32 txKey = keccak256(abi.encodePacked(_chainIds[i], _transactionHashes[i]));
            validatedTransactions[txKey] = _isValid[i];
        }
    }
}
