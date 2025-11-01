// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";

/**
 * @title ITimeLock
 * @dev Interface for TimeLock contract with operation storage and mapping
 */
interface ITimeLock {
    enum OperationState {
        Queued,
        Executed,
        Cancelled,
        Expired
    }
    
    struct Operation {
        bytes32 id;
        address target;
        bytes data;
        uint256 eta;
        OperationState state;
        bool executed;
        OperationState result;
        bytes returnData;
        address queuedBy;
        uint256 createdAt;
    }
    
    event OperationQueued(
        bytes32 indexed id,
        address indexed target,
        bytes32 indexed dataHash,
        uint256 eta,
        address queuedBy
    );
    
    event OperationExecuted(
        bytes32 indexed id,
        bool indexed success,
        bytes returnData
    );
    
    event OperationCancelled(
        bytes32 indexed id,
        string reason
    );
    
    event MinDelayUpdated(
        uint256 oldDelay,
        uint256 newDelay,
        address indexed admin
    );
    
    function queueOperation(
        address target,
        bytes calldata data,
        uint256 delay
    ) external returns (bytes32 operationId);
    
    function executeOperation(bytes32 operationId) external payable returns (bool success, bytes memory returnData);
    function cancelOperation(bytes32 operationId, string calldata reason) external;
    function executeBatch(bytes32[] calldata operationIds) external returns (bool[] memory successes);
    function cancelBatch(bytes32[] calldata operationIds, string[] calldata reasons) external;
    
    function getOperation(bytes32 operationId) external view returns (Operation memory);
    function getDelay() external view returns (uint256);
    function isOperationReady(bytes32 operationId) external view returns (bool);
    function isOperationPending(bytes32 operationId) external view returns (bool);
    
    // Function to hash operation parameters
    function hashOperation(
        address target,
        bytes calldata data,
        uint256 delay
    ) external pure returns (bytes32);
}

/**
 * @title TimeLock
 * @dev Governance time lock contract with deterministic operation registry
 * Implements exactly-once execution semantics and parameter hashing
 */
contract TimeLock is ITimeLock, AccessControl, ReentrancyGuard, Pausable {
    // Constants
    bytes32 public constant TIMELOCK_ADMIN_ROLE = keccak256("TIMELOCK_ADMIN_ROLE");
    bytes32 public constant TIMELOCK_OPERATOR_ROLE = keccak256("TIMELOCK_OPERATOR_ROLE");
    
    // Storage
    uint256 public minDelay;
    mapping(bytes32 => Operation) public operations;
    mapping(bytes32 => mapping(address => uint256)) public operationConfirmations;
    mapping(address => bool) public authorizedCallers;
    
    // State tracking
    uint256 public operationCount;
    uint256 public successfulOperations;
    uint256 public failedOperations;
    uint256 public cancelledOperations;
    
    // Events
    event OperationQueuedBy(
        bytes32 indexed id,
        address indexed queuedBy,
        uint256 timestamp
    );
    
    event OperationExecutedBy(
        bytes32 indexed id,
        address indexed executor,
        uint256 gasUsed,
        bool success
    );
    
    event CallerAuthorizationUpdated(
        address indexed caller,
        bool authorized,
        address indexed admin
    );
    
    event BatchOperationExecuted(
        bytes32[] indexed operationIds,
        uint256 successfulCount,
        uint256 failedCount,
        address indexed executor
    );
    
    constructor(
        uint256 minDelay_,
        address admin_,
        address operator_
    ) {
        require(admin_ != address(0), "TimeLock: Invalid admin");
        require(operator_ != address(0), "TimeLock: Invalid operator");
        require(minDelay_ >= 1 days, "TimeLock: Delay too short");
        require(minDelay_ <= 30 days, "TimeLock: Delay too long");
        
        minDelay = minDelay_;
        
        _setupRole(DEFAULT_ADMIN_ROLE, admin_);
        _setupRole(TIMELOCK_ADMIN_ROLE, admin_);
        _setupRole(TIMELOCK_OPERATOR_ROLE, operator_);
        _setupRole(TIMELOCK_ADMIN_ROLE, operator_);
        
        authorizedCallers[admin_] = true;
    }
    
    /**
     * @dev Queue operation for delayed execution
     * @param target Contract to call
     * @param data Call data
     * @param delay Delay before execution (must be >= minDelay)
     * @return operationId Unique operation identifier
     */
    function queueOperation(
        address target,
        bytes calldata data,
        uint256 delay
    ) external override nonReentrant whenNotPaused returns (bytes32 operationId) {
        require(authorizedCallers[msg.sender] || hasRole(TIMELOCK_ADMIN_ROLE, msg.sender), 
                "TimeLock: Unauthorized caller");
        require(target != address(0), "TimeLock: Invalid target");
        require(delay >= minDelay, "TimeLock: Delay too short");
        require(delay <= minDelay * 2, "TimeLock: Delay too long");
        
        // Hash operation parameters
        operationId = _hashOperation(target, data, delay);
        require(operations[operationId].id == bytes32(0), "TimeLock: Operation already queued");
        
        // Create operation
        operations[operationId] = Operation({
            id: operationId,
            target: target,
            data: data,
            eta: block.timestamp + delay,
            state: OperationState.Queued,
            executed: false,
            result: OperationState.Queued,
            returnData: new bytes(0),
            queuedBy: msg.sender,
            createdAt: block.timestamp
        });
        
        operationCount++;
        
        emit OperationQueued(operationId, target, keccak256(data), block.timestamp + delay, msg.sender);
        emit OperationQueuedBy(operationId, msg.sender, block.timestamp);
    }
    
    /**
     * @dev Execute queued operation
     * @param operationId Operation identifier
     * @return success Whether execution was successful
     * @return returnData Return data from the call
     */
    function executeOperation(bytes32 operationId) 
        external payable override nonReentrant whenNotPaused 
        returns (bool success, bytes memory returnData) 
    {
        Operation storage operation = operations[operationId];
        require(operation.id != bytes32(0), "TimeLock: Operation not found");
        require(operation.state == OperationState.Queued, "TimeLock: Operation not in queue");
        require(block.timestamp >= operation.eta, "TimeLock: Operation not ready");
        require(!operation.executed, "TimeLock: Operation already executed");
        
        // Mark as executed to prevent re-entrancy
        operation.executed = true;
        operation.state = OperationState.Executed;
        
        uint256 gasStart = gasleft();
        
        try operation.target.call{value: msg.value}(operation.data) 
            returns (bytes memory returnedData) 
        {
            success = true;
            returnData = returnedData;
            operation.result = OperationState.Executed;
            successfulOperations++;
        } catch Error(string memory reason) {
            success = false;
            returnData = bytes(reason);
            operation.result = OperationState.Cancelled;
            failedOperations++;
        } catch Panic(uint256 errorCode) {
            success = false;
            returnData = abi.encodePacked(errorCode);
            operation.result = OperationState.Cancelled;
            failedOperations++;
        } catch (bytes memory reason) {
            success = false;
            returnData = reason;
            operation.result = OperationState.Cancelled;
            failedOperations++;
        }
        
        operation.returnData = returnData;
        
        uint256 gasUsed = gasStart - gasleft();
        
        emit OperationExecuted(operationId, success, returnData);
        emit OperationExecutedBy(operationId, msg.sender, gasUsed, success);
    }
    
    /**
     * @dev Cancel queued operation
     * @param operationId Operation identifier
     * @param reason Cancellation reason
     */
    function cancelOperation(bytes32 operationId, string calldata reason) 
        external override nonReentrant onlyRole(TIMELOCK_ADMIN_ROLE) 
    {
        Operation storage operation = operations[operationId];
        require(operation.id != bytes32(0), "TimeLock: Operation not found");
        require(operation.state == OperationState.Queued, "TimeLock: Operation not in queue");
        require(!operation.executed, "TimeLock: Operation already executed");
        
        operation.state = OperationState.Cancelled;
        operation.result = OperationState.Cancelled;
        operation.returnData = bytes(reason);
        cancelledOperations++;
        
        emit OperationCancelled(operationId, reason);
    }
    
    /**
     * @dev Execute multiple operations in batch
     * @param operationIds Array of operation identifiers
     * @return successes Array of success flags
     */
    function executeBatch(bytes32[] calldata operationIds) 
        external override nonReentrant whenNotPaused 
        returns (bool[] memory successes) 
    {
        require(operationIds.length > 0, "TimeLock: Empty batch");
        require(operationIds.length <= 10, "TimeLock: Batch too large");
        
        successes = new bool[](operationIds.length);
        uint256 successfulCount = 0;
        uint256 failedCount = 0;
        
        for (uint256 i = 0; i < operationIds.length; i++) {
            try this.executeOperation(operationIds[i]) 
                returns (bool success, bytes memory) 
            {
                successes[i] = success;
                if (success) {
                    successfulCount++;
                } else {
                    failedCount++;
                }
            } catch {
                successes[i] = false;
                failedCount++;
            }
        }
        
        emit BatchOperationExecuted(operationIds, successfulCount, failedCount, msg.sender);
    }
    
    /**
     * @dev Cancel multiple operations in batch
     * @param operationIds Array of operation identifiers
     * @param reasons Array of cancellation reasons
     */
    function cancelBatch(bytes32[] calldata operationIds, string[] calldata reasons) 
        external override onlyRole(TIMELOCK_ADMIN_ROLE) 
    {
        require(operationIds.length == reasons.length, "TimeLock: Mismatched arrays");
        require(operationIds.length > 0, "TimeLock: Empty batch");
        require(operationIds.length <= 10, "TimeLock: Batch too large");
        
        for (uint256 i = 0; i < operationIds.length; i++) {
            cancelOperation(operationIds[i], reasons[i]);
        }
    }
    
    /**
     * @dev Update minimum delay
     * @param newDelay New minimum delay
     */
    function updateMinDelay(uint256 newDelay) 
        external onlyRole(TIMELOCK_ADMIN_ROLE) 
    {
        require(newDelay >= 1 days, "TimeLock: Delay too short");
        require(newDelay <= 30 days, "TimeLock: Delay too long");
        require(newDelay != minDelay, "TimeLock: No change");
        
        uint256 oldDelay = minDelay;
        minDelay = newDelay;
        
        emit MinDelayUpdated(oldDelay, newDelay, msg.sender);
    }
    
    /**
     * @dev Update caller authorization
     * @param caller Address to authorize/unauthorize
     * @param authorized Authorization flag
     */
    function updateCallerAuthorization(address caller, bool authorized) 
        external onlyRole(TIMELOCK_ADMIN_ROLE) 
    {
        require(caller != address(0), "TimeLock: Invalid caller");
        
        authorizedCallers[caller] = authorized;
        
        emit CallerAuthorizationUpdated(caller, authorized, msg.sender);
    }
    
    /**
     * @dev Mark operation as expired (automatic cleanup)
     * @param operationId Operation identifier
     */
    function expireOperation(bytes32 operationId) external {
        Operation storage operation = operations[operationId];
        require(operation.id != bytes32(0), "TimeLock: Operation not found");
        require(operation.state == OperationState.Queued, "TimeLock: Operation not in queue");
        require(block.timestamp > operation.eta + 7 days, "TimeLock: Operation not expired");
        
        operation.state = OperationState.Expired;
        operation.result = OperationState.Expired;
    }
    
    // ===== INTERNAL FUNCTIONS =====
    
    /**
     * @dev Hash operation parameters to create unique ID
     * @param target Target contract
     * @param data Call data
     * @param delay Execution delay
     * @return operationId Hash of operation parameters
     */
    function _hashOperation(
        address target,
        bytes memory data,
        uint256 delay
    ) internal pure returns (bytes32 operationId) {
        return keccak256(abi.encode(
            target,
            keccak256(data),
            delay,
            block.chainid
        ));
    }
    
    // ===== VIEW FUNCTIONS =====
    
    /**
     * @dev Get operation details
     * @param operationId Operation identifier
     * @return operation Operation struct
     */
    function getOperation(bytes32 operationId) 
        external view override returns (Operation memory) 
    {
        return operations[operationId];
    }
    
    function getDelay() external view override returns (uint256) {
        return minDelay;
    }
    
    /**
     * @dev Check if operation is ready for execution
     * @param operationId Operation identifier
     * @return ready Whether operation is ready
     */
    function isOperationReady(bytes32 operationId) 
        external view override returns (bool ready) 
    {
        Operation storage operation = operations[operationId];
        ready = operation.id != bytes32(0) && 
                operation.state == OperationState.Queued && 
                !operation.executed && 
                block.timestamp >= operation.eta;
    }
    
    /**
     * @dev Check if operation is still pending
     * @param operationId Operation identifier
     * @return pending Whether operation is pending
     */
    function isOperationPending(bytes32 operationId) 
        external view override returns (bool pending) 
    {
        Operation storage operation = operations[operationId];
        pending = operation.id != bytes32(0) && 
                  operation.state == OperationState.Queued && 
                  !operation.executed;
    }
    
    /**
     * @dev Get operation status
     * @param operationId Operation identifier
     * @return state Operation state
     * @return timeRemaining Time remaining until execution (0 if ready)
     */
    function getOperationStatus(bytes32 operationId) 
        external view returns (OperationState state, uint256 timeRemaining) 
    {
        Operation storage operation = operations[operationId];
        state = operation.state;
        
        if (operation.state == OperationState.Queued) {
            if (block.timestamp >= operation.eta) {
                timeRemaining = 0;
            } else {
                timeRemaining = operation.eta - block.timestamp;
            }
        }
    }
    
    /**
     * @dev Hash operation parameters
     * @param target Target contract
     * @param data Call data
     * @param delay Execution delay
     * @return operationId Hash of parameters
     */
    function hashOperation(
        address target,
        bytes calldata data,
        uint256 delay
    ) external pure override returns (bytes32) {
        return _hashOperation(target, data, delay);
    }
    
    /**
     * @dev Get operation statistics
     * @return total Total operations
     * @return successful Successful operations
     * @return failed Failed operations
     * @return cancelled Cancelled operations
     */
    function getOperationStats() external view returns (
        uint256 total,
        uint256 successful,
        uint256 failed,
        uint256 cancelled
    ) {
        return (operationCount, successfulOperations, failedOperations, cancelledOperations);
    }
    
    /**
     * @dev Check if caller is authorized
     * @param caller Address to check
     * @return authorized Whether caller is authorized
     */
    function isCallerAuthorized(address caller) external view returns (bool authorized) {
        return authorizedCallers[caller] || hasRole(TIMELOCK_ADMIN_ROLE, caller);
    }
    
    /**
     * @dev Get operation count by state
     * @param state Operation state to count
     * @return count Number of operations in given state
     */
    function getOperationCountByState(OperationState state) external view returns (uint256 count) {
        // This is a simplified implementation
        // In production, you'd maintain separate counts per state
        count = 0;
        
        // Note: This would require iterating all operations which is not gas efficient
        // For production, maintain separate mappings per state
        count = state == OperationState.Queued ? operationCount - successfulOperations - failedOperations - cancelledOperations : 0;
    }
    
    // ===== ADMIN FUNCTIONS =====
    
    function pause(string calldata reason) external onlyRole(TIMELOCK_ADMIN_ROLE) {
        _pause();
    }
    
    function unpause(string calldata reason) external onlyRole(TIMELOCK_ADMIN_ROLE) {
        _unpause();
    }
    
    function grantTimelockAdmin(address account) 
        external onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        grantRole(TIMELOCK_ADMIN_ROLE, account);
    }
    
    function revokeTimelockAdmin(address account) 
        external onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        revokeRole(TIMELOCK_ADMIN_ROLE, account);
    }
}
