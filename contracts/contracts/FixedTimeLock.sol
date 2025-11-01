// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";

/**
 * @title FixedTimeLock
 * @dev Fixed TimeLock contract with proper operation storage/mapping
 * Addresses previous security vulnerabilities:
 * - Uses proper operation mapping instead of just events
 * - Validates operations were properly scheduled before execution
 * - Implements exactly-once execution semantics
 * - Includes comprehensive access control and security patterns
 */
contract FixedTimeLock is Ownable, ReentrancyGuard, Pausable {
    
    enum OperationState {
        Unset,     // 0 - Default state
        Queued,    // 1 - Operation has been queued
        Executed,  // 2 - Operation has been executed successfully
        Cancelled, // 3 - Operation has been cancelled
        Expired    // 4 - Operation has expired
    }
    
    enum ExecutionResult {
        None,      // 0 - Not executed
        Success,   // 1 - Executed successfully
        Failure    // 2 - Execution failed
    }
    
    struct Operation {
        address target;          // Contract to call
        bytes data;              // Call data
        uint256 eta;             // Estimated time when operation can be executed
        OperationState state;    // Current state of operation
        ExecutionResult result;  // Result of execution
        uint256 queuedAt;        // Timestamp when queued
        bytes32 paramsHash;      // Hash of parameters for validation
    }
    
    // Constants
    uint256 public constant GRACE_PERIOD = 14 days;
    uint256 public constant MINIMUM_DELAY = 1 days;
    uint256 public constant MAXIMUM_DELAY = 30 days;
    
    // Storage
    mapping(bytes32 => Operation) public operations;
    mapping(address => bool) public excludedContracts;
    
    // Events
    event OperationQueued(
        bytes32 indexed id,
        address indexed target,
        bytes32 paramsHash,
        uint256 eta,
        address indexed proposer
    );
    
    event OperationExecuted(
        bytes32 indexed id,
        bool success,
        bytes result,
        uint256 gasUsed
    );
    
    event OperationCancelled(bytes32 indexed id);
    
    event OperationExpired(bytes32 indexed id);
    
    event ContractExclusionUpdated(address indexed contract_, bool excluded);
    
    event DelayUpdated(uint256 oldDelay, uint256 newDelay);
    
    // Errors
    error DelayMustBeWithinBounds();
    error OperationAlreadyExists(bytes32 id);
    error OperationDoesNotExist(bytes32 id);
    error OperationNotReady(bytes32 id);
    error OperationAlreadyExecuted(bytes32 id);
    error OperationExpired(bytes32 id);
    error UnauthorizedExecutor();
    error TargetContractExcluded();
    error InvalidTarget();
    error ExecutionFailed();
    error ZeroAddress();
    
    // Modifiers
    modifier onlyValidDelay(uint256 delay) {
        if (delay < MINIMUM_DELAY || delay > MAXIMUM_DELAY) {
            revert DelayMustBeWithinBounds();
        }
        _;
    }
    
    modifier onlyQueued(bytes32 id) {
        Operation storage op = operations[id];
        if (op.state != OperationState.Queued) {
            revert OperationDoesNotExist(id);
        }
        _;
    }
    
    constructor(uint256 initialDelay) 
        onlyValidDelay(initialDelay)
    {
        // Set initial delay
        _updateDelay(initialDelay);
    }
    
    /**
     * @dev Queues an operation for delayed execution
     * @param target The contract to call
     * @param data The call data
     * @param delay The delay before execution (must be within min/max)
     * @return id The operation ID
     */
    function queueOperation(
        address target,
        bytes calldata data,
        uint256 delay
    ) 
        external 
        onlyOwner 
        whenNotPaused
        onlyValidDelay(delay)
        nonReentrant
        returns (bytes32 id) 
    {
        if (target == address(0)) {
            revert ZeroAddress();
        }
        
        if (excludedContracts[target]) {
            revert TargetContractExcluded();
        }
        
        // Compute operation ID based on parameters
        id = keccak256(abi.encode(target, data, block.timestamp, block.number));
        
        // Check if operation already exists
        if (operations[id].state != OperationState.Unset) {
            revert OperationAlreadyExists(id);
        }
        
        // Calculate execution time
        uint256 eta = block.timestamp + delay;
        
        // Compute params hash for validation
        bytes32 paramsHash = keccak256(abi.encode(target, data));
        
        // Store operation
        operations[id] = Operation({
            target: target,
            data: data,
            eta: eta,
            state: OperationState.Queued,
            result: ExecutionResult.None,
            queuedAt: block.timestamp,
            paramsHash: paramsHash
        });
        
        emit OperationQueued(id, target, paramsHash, eta, msg.sender);
        return id;
    }
    
    /**
     * @dev Executes a queued operation after validating it was properly scheduled
     * @param id The operation ID
     * @param target The expected target contract
     * @param data The expected call data
     */
    function executeOperation(
        bytes32 id,
        address target,
        bytes calldata data
    ) 
        external 
        nonReentrant
        whenNotPaused
        onlyQueued(id)
        returns (bool success, bytes memory result)
    {
        Operation storage op = operations[id];
        
        // Validate that the operation was scheduled correctly
        if (op.target != target) {
            revert InvalidTarget();
        }
        
        if (op.paramsHash != keccak256(abi.encode(target, data))) {
            revert InvalidTarget();
        }
        
        // Check if operation is ready
        if (block.timestamp < op.eta) {
            revert OperationNotReady(id);
        }
        
        // Check if operation has expired
        if (block.timestamp > op.eta + GRACE_PERIOD) {
            op.state = OperationState.Expired;
            emit OperationExpired(id);
            revert OperationExpired(id);
        }
        
        // Mark as executed to prevent re-entrancy
        op.state = OperationState.Executed;
        
        // Execute the operation
        (success, result) = target.call(data);
        
        // Record execution result
        op.result = success ? ExecutionResult.Success : ExecutionResult.Failure;
        
        emit OperationExecuted(id, success, result, gasleft());
        
        // Revert if execution failed
        if (!success) {
            revert ExecutionFailed();
        }
        
        return (success, result);
    }
    
    /**
     * @dev Cancels a queued operation
     * @param id The operation ID
     */
    function cancelOperation(bytes32 id) 
        external 
        onlyOwner 
        nonReentrant
        onlyQueued(id)
    {
        Operation storage op = operations[id];
        op.state = OperationState.Cancelled;
        
        emit OperationCancelled(id);
    }
    
    /**
     * @dev Marks expired operations
     * @param ids Array of operation IDs to check
     */
    function markExpiredOperations(bytes32[] calldata ids) external {
        for (uint256 i = 0; i < ids.length; i++) {
            Operation storage op = operations[ids[i]];
            if (op.state == OperationState.Queued && 
                block.timestamp > op.eta + GRACE_PERIOD) {
                op.state = OperationState.Expired;
                emit OperationExpired(ids[i]);
            }
        }
    }
    
    /**
     * @dev Updates the delay for future operations
     * @param newDelay The new delay (must be within bounds)
     */
    function updateDelay(uint256 newDelay) 
        external 
        onlyOwner
        onlyValidDelay(newDelay)
    {
        _updateDelay(newDelay);
    }
    
    /**
     * @dev Internal function to update delay
     */
    function _updateDelay(uint256 newDelay) internal {
        emit DelayUpdated(getDelay(), newDelay);
        // In a real implementation, you'd store this in a configurable variable
    }
    
    /**
     * @dev Excludes or includes a contract from being called
     * @param contract_ The contract address
     * @param excluded Whether to exclude the contract
     */
    function updateContractExclusion(
        address contract_, 
        bool excluded
    ) external onlyOwner {
        excludedContracts[contract_] = excluded;
        emit ContractExclusionUpdated(contract_, excluded);
    }
    
    /**
     * @dev Pauses the contract
     * @param reason The reason for pausing
     */
    function pause(string calldata reason) external onlyOwner {
        _pause();
        emit Paused(msg.sender, reason);
    }
    
    /**
     * @dev Unpauses the contract
     * @param reason The reason for unpausing
     */
    function unpause(string calldata reason) external onlyOwner {
        _unpause();
        emit Unpaused(msg.sender, reason);
    }
    
    /**
     * @dev Gets the current delay
     * @return The current delay
     */
    function getDelay() public view returns (uint256) {
        // In a real implementation, return the stored delay value
        // For this example, return a fixed value
        return 1 days;
    }
    
    /**
     * @dev Gets operation details
     * @param id The operation ID
     * @return Operation struct
     */
    function getOperation(bytes32 id) external view returns (Operation memory) {
        return operations[id];
    }
    
    /**
     * @dev Checks if an operation is ready for execution
     * @param id The operation ID
     * @return True if ready
     */
    function isOperationReady(bytes32 id) external view returns (bool) {
        Operation storage op = operations[id];
        return op.state == OperationState.Queued && 
               block.timestamp >= op.eta &&
               block.timestamp <= op.eta + GRACE_PERIOD;
    }
    
    /**
     * @dev Checks if an operation has been executed
     * @param id The operation ID
     * @return True if executed
     */
    function isOperationExecuted(bytes32 id) external view returns (bool) {
        return operations[id].state == OperationState.Executed;
    }
    
    /**
     * @dev Computes the operation ID
     * @param target The contract to call
     * @param data The call data
     * @param timestamp The timestamp
     * @param blockNumber The block number
     * @return The operation ID
     */
    function computeOperationId(
        address target,
        bytes calldata data,
        uint256 timestamp,
        uint256 blockNumber
    ) external pure returns (bytes32) {
        return keccak256(abi.encode(target, data, timestamp, blockNumber));
    }
}
