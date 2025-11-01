// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/utils/math/SafeMath.sol";

/**
 * @title ITreasuryManager
 * @dev Interface for treasury management contract
 */
interface ITreasuryManager {
    enum OperationType {
        DEPOSIT,
        WITHDRAWAL,
        INVESTMENT,
        REBALANCING,
        EMERGENCY_TRANSFER
    }
    
    struct TreasuryOperation {
        bytes32 operationId;
        OperationType operationType;
        address token;
        uint256 amount;
        address target;
        string reason;
        address initiatedBy;
        uint256 timestamp;
        bool executed;
        bytes32 executionData;
    }
    
    struct InvestmentPosition {
        bytes32 positionId;
        address asset;
        uint256 amount;
        uint256 investedAt;
        uint256 targetReturn; // Basis points
        uint256 maxLoss; // Basis points
        address manager;
        bool active;
    }
    
    struct TreasuryPolicy {
        uint256 maxSingleWithdrawal; // Basis points of total treasury
        uint256 maxDailyWithdrawal; // Basis points of total treasury
        uint256 investmentLimits; // Mapping of asset to max allocation
        uint256 rebalanceThreshold; // Basis points deviation trigger
        bool emergencyMode;
        address emergencyRecipient;
    }
    
    event OperationQueued(
        bytes32 indexed operationId,
        OperationType indexed operationType,
        address indexed token,
        uint256 amount,
        address target,
        string reason
    );
    
    event OperationExecuted(
        bytes32 indexed operationId,
        OperationType indexed operationType,
        uint256 amount,
        address indexed executor,
        bytes32 result
    );
    
    event InvestmentMade(
        bytes32 indexed positionId,
        address indexed asset,
        uint256 amount,
        uint256 expectedReturn
    );
    
    event InvestmentReturned(
        bytes32 indexed positionId,
        uint256 principal,
        uint256 returns,
        uint256 total
    );
    
    event RebalanceExecuted(
        string reason,
        address indexed by,
        uint256 timestamp
    );
    
    event TreasuryPolicyUpdated(
        TreasuryPolicy oldPolicy,
        TreasuryPolicy newPolicy,
        address indexed updatedBy
    );
    
    // Core treasury functions
    function queueOperation(
        OperationType operationType,
        address token,
        uint256 amount,
        address target,
        string calldata reason
    ) external returns (bytes32 operationId);
    
    function executeOperation(bytes32 operationId, bytes calldata executionData) external;
    function cancelOperation(bytes32 operationId, string calldata reason) external;
    
    // Investment functions
    function makeInvestment(
        address asset,
        uint256 amount,
        uint256 targetReturn,
        uint256 maxLoss,
        address manager
    ) external returns (bytes32 positionId);
    
    function closeInvestment(bytes32 positionId, string calldata reason) external;
    function rebalancePortfolio(string calldata reason) external;
    
    // View functions
    function getTreasuryBalance(address token) external view returns (uint256);
    function getTotalTreasuryValue() external view returns (uint256);
    function getOperation(bytes32 operationId) external view returns (TreasuryOperation memory);
    function getInvestment(bytes32 positionId) external view returns (InvestmentPosition memory);
    function getPolicy() external view returns (TreasuryPolicy memory);
    
    // Emergency functions
    function emergencyTransfer(address token, uint256 amount, string calldata reason) external;
    function activateEmergencyMode(address recipient, string calldata reason) external;
}

/**
 * @title TreasuryManager
 * @dev Advanced treasury management with investment and rebalancing capabilities
 */
contract TreasuryManager is ITreasuryManager, AccessControl, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;
    using SafeMath for uint256;
    
    // Roles
    bytes32 public constant TREASURY_MANAGER_ROLE = keccak256("TREASURY_MANAGER_ROLE");
    bytes32 public constant INVESTMENT_MANAGER_ROLE = keccak256("INVESTMENT_MANAGER_ROLE");
    bytes32 public constant EMERGENCY_ADMIN_ROLE = keccak256("EMERGENCY_ADMIN_ROLE");
    
    // Treasury state
    mapping(address => uint256) public treasuryBalances;
    mapping(bytes32 => TreasuryOperation) public operations;
    mapping(bytes32 => InvestmentPosition) public investments;
    mapping(address => uint256) public lastWithdrawal;
    
    TreasuryPolicy public policy;
    address[] public supportedTokens;
    uint256 public totalTreasuryValue;
    
    // Constants
    uint256 public constant MAX_BPS = 10000;
    uint256 public constant MIN_INVESTMENT_AMOUNT = 1000 * 10**18; // 1K tokens minimum
    uint256 public constant INVESTMENT_TIMEOUT = 365 days;
    
    // Events
    event TreasuryDeposit(
        address indexed token,
        uint256 amount,
        address indexed from,
        string reason
    );
    
    event TreasuryWithdrawal(
        address indexed token,
        uint256 amount,
        address indexed to,
        string reason
    );
    
    event InvestmentApproved(
        bytes32 indexed positionId,
        address indexed manager,
        bool approved
    );
    
    constructor() {
        _setupRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _setupRole(TREASURY_MANAGER_ROLE, msg.sender);
        _setupRole(INVESTMENT_MANAGER_ROLE, msg.sender);
        _setupRole(EMERGENCY_ADMIN_ROLE, msg.sender);
        
        // Set default policy
        policy = TreasuryPolicy({
            maxSingleWithdrawal: 1000, // 10% of treasury
            maxDailyWithdrawal: 2000, // 20% of treasury
            investmentLimits: new uint256(0), // Will be set per asset
            rebalanceThreshold: 500, // 5% deviation
            emergencyMode: false,
            emergencyRecipient: msg.sender
        });
    }
    
    // ===== CORE TREASURY FUNCTIONS =====
    
    /**
     * @dev Deposit funds to treasury
     * @param token Token address
     * @param amount Amount to deposit
     * @param reason Deposit reason
     */
    function depositToTreasury(
        address token,
        uint256 amount,
        string calldata reason
    ) external payable nonReentrant whenNotPaused {
        require(amount > 0, "Treasury: Invalid amount");
        
        if (token == address(0)) {
            require(msg.value == amount, "Treasury: ETH amount mismatch");
            treasuryBalances[address(0)] = treasuryBalances[address(0)].add(amount);
        } else {
            require(msg.value == 0, "Treasury: No ETH expected");
            IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
            treasuryBalances[token] = treasuryBalances[token].add(amount);
        }
        
        totalTreasuryValue = totalTreasuryValue.add(amount);
        
        emit TreasuryDeposit(token, amount, msg.sender, reason);
    }
    
    /**
     * @dev Queue treasury operation for timelock execution
     * @param operationType Type of operation
     * @param token Token address
     * @param amount Operation amount
     * @param target Target address
     * @param reason Operation reason
     * @return operationId Unique operation identifier
     */
    function queueOperation(
        OperationType operationType,
        address token,
        uint256 amount,
        address target,
        string calldata reason
    ) external override nonReentrant whenNotPaused onlyRole(TREASURY_MANAGER_ROLE) 
        returns (bytes32 operationId) 
    {
        require(amount > 0, "Treasury: Invalid amount");
        require(target != address(0), "Treasury: Invalid target");
        
        operationId = keccak256(abi.encodePacked(
            operationType,
            token,
            amount,
            target,
            msg.sender,
            block.timestamp,
            block.number
        ));
        
        require(operations[operationId].operationId == bytes32(0), "Treasury: Operation already exists");
        
        operations[operationId] = TreasuryOperation({
            operationId: operationId,
            operationType: operationType,
            token: token,
            amount: amount,
            target: target,
            reason: reason,
            initiatedBy: msg.sender,
            timestamp: block.timestamp,
            executed: false,
            executionData: bytes32(0)
        });
        
        emit OperationQueued(operationId, operationType, token, amount, target, reason);
    }
    
    /**
     * @dev Execute queued operation
     * @param operationId Operation identifier
     * @param executionData Additional execution data
     */
    function executeOperation(bytes32 operationId, bytes calldata executionData) 
        external override nonReentrant whenNotPaused onlyRole(TREASURY_MANAGER_ROLE) 
    {
        TreasuryOperation storage operation = operations[operationId];
        require(operation.operationId != bytes32(0), "Treasury: Operation not found");
        require(!operation.executed, "Treasury: Operation already executed");
        require(operation.timestamp + 1 days <= block.timestamp, "Treasury: Operation too new"); // 1 day delay
        
        operation.executed = true;
        operation.executionData = keccak256(executionData);
        
        bool success = false;
        
        if (operation.operationType == OperationType.WITHDRAWAL) {
            success = _executeWithdrawal(operation);
        } else if (operation.operationType == OperationType.INVESTMENT) {
            success = _executeInvestment(operation);
        } else if (operation.operationType == OperationType.REBALANCING) {
            success = _executeRebalance(operation, executionData);
        }
        
        require(success, "Treasury: Operation execution failed");
        
        emit OperationExecuted(operationId, operation.operationType, operation.amount, msg.sender, operation.executionData);
    }
    
    /**
     * @dev Cancel queued operation
     * @param operationId Operation identifier
     * @param reason Cancellation reason
     */
    function cancelOperation(bytes32 operationId, string calldata reason) 
        external override onlyRole(TREASURY_MANAGER_ROLE) 
    {
        TreasuryOperation storage operation = operations[operationId];
        require(operation.operationId != bytes32(0), "Treasury: Operation not found");
        require(!operation.executed, "Treasury: Operation already executed");
        
        operation.executed = true; // Mark as cancelled
        operation.executionData = keccak256("cancelled");
        
        emit OperationExecuted(operationId, operation.operationType, 0, msg.sender, "cancelled");
    }
    
    // ===== INVESTMENT FUNCTIONS =====
    
    /**
     * @dev Make investment from treasury
     * @param asset Asset to invest in
     * @param amount Investment amount
     * @param targetReturn Expected return (basis points)
     * @param maxLoss Maximum acceptable loss (basis points)
     * @param manager Investment manager
     * @return positionId Investment position identifier
     */
    function makeInvestment(
        address asset,
        uint256 amount,
        uint256 targetReturn,
        uint256 maxLoss,
        address manager
    ) external override nonReentrant whenNotPaused onlyRole(INVESTMENT_MANAGER_ROLE) 
        returns (bytes32 positionId) 
    {
        require(amount >= MIN_INVESTMENT_AMOUNT, "Treasury: Investment amount too small");
        require(treasuryBalances[asset] >= amount, "Treasury: Insufficient treasury balance");
        require(targetReturn <= MAX_BPS, "Treasury: Invalid target return");
        require(maxLoss <= MAX_BPS, "Treasury: Invalid max loss");
        
        positionId = keccak256(abi.encodePacked(
            asset,
            amount,
            targetReturn,
            maxLoss,
            manager,
            block.timestamp
        ));
        
        require(investments[positionId].positionId == bytes32(0), "Treasury: Position already exists");
        
        // Update treasury balance
        treasuryBalances[asset] = treasuryBalances[asset].sub(amount);
        totalTreasuryValue = totalTreasuryValue.sub(amount);
        
        // Create investment position
        investments[positionId] = InvestmentPosition({
            positionId: positionId,
            asset: asset,
            amount: amount,
            investedAt: block.timestamp,
            targetReturn: targetReturn,
            maxLoss: maxLoss,
            manager: manager,
            active: true
        });
        
        emit InvestmentMade(positionId, asset, amount, targetReturn);
    }
    
    /**
     * @dev Close investment position
     * @param positionId Investment position identifier
     * @param reason Closure reason
     */
    function closeInvestment(bytes32 positionId, string calldata reason) 
        external override nonReentrant whenNotPaused onlyRole(INVESTMENT_MANAGER_ROLE) 
    {
        InvestmentPosition storage position = investments[positionId];
        require(position.positionId != bytes32(0), "Treasury: Position not found");
        require(position.active, "Treasury: Position already closed");
        
        position.active = false;
        
        // Calculate returns (simplified - in production this would be based on actual performance)
        uint256 returns = position.amount.mul(position.targetReturn).div(MAX_BPS);
        uint256 totalReturn = position.amount.add(returns);
        
        // Update treasury balance
        treasuryBalances[position.asset] = treasuryBalances[position.asset].add(totalReturn);
        totalTreasuryValue = totalTreasuryValue.add(totalReturn);
        
        emit InvestmentReturned(positionId, position.amount, returns, totalReturn);
    }
    
    /**
     * @dev Rebalance treasury portfolio
     * @param reason Rebalance reason
     */
    function rebalancePortfolio(string calldata reason) 
        external override nonReentrant whenNotPaused onlyRole(TREASURY_MANAGER_ROLE) 
    {
        // Simplified rebalancing logic
        // In production, this would implement complex rebalancing strategies
        
        emit RebalanceExecuted(reason, msg.sender, block.timestamp);
    }
    
    // ===== INTERNAL FUNCTIONS =====
    
    /**
     * @dev Execute withdrawal operation
     * @param operation Operation to execute
     * @return success Whether execution was successful
     */
    function _executeWithdrawal(TreasuryOperation storage operation) internal returns (bool success) {
        require(treasuryBalances[operation.token] >= operation.amount, "Treasury: Insufficient balance");
        
        // Check withdrawal limits
        uint256 maxSingleWithdrawal = totalTreasuryValue.mul(policy.maxSingleWithdrawal).div(MAX_BPS);
        require(operation.amount <= maxSingleWithdrawal, "Treasury: Exceeds single withdrawal limit");
        
        // Check daily limits
        uint256 dailyWithdrawn = _getDailyWithdrawn(operation.token);
        uint256 maxDailyWithdrawal = totalTreasuryValue.mul(policy.maxDailyWithdrawal).div(MAX_BPS);
        require(dailyWithdrawn + operation.amount <= maxDailyWithdrawal, "Treasury: Exceeds daily limit");
        
        // Execute withdrawal
        treasuryBalances[operation.token] = treasuryBalances[operation.token].sub(operation.amount);
        totalTreasuryValue = totalTreasuryValue.sub(operation.amount);
        
        if (operation.token == address(0)) {
            (success, ) = operation.target.call{value: operation.amount}("");
        } else {
            IERC20(operation.token).safeTransfer(operation.target, operation.amount);
            success = true;
        }
        
        lastWithdrawal[operation.token] = block.timestamp;
        
        emit TreasuryWithdrawal(operation.token, operation.amount, operation.target, operation.reason);
    }
    
    /**
     * @dev Execute investment operation
     * @param operation Operation to execute
     * @return success Whether execution was successful
     */
    function _executeInvestment(TreasuryOperation storage operation) internal returns (bool success) {
        // Investment execution logic
        // This would integrate with external investment protocols
        success = true;
    }
    
    /**
     * @dev Execute rebalance operation
     * @param operation Operation to execute
     * @param executionData Rebalance data
     * @return success Whether execution was successful
     */
    function _executeRebalance(TreasuryOperation storage operation, bytes calldata executionData) 
        internal returns (bool success) 
    {
        // Rebalance execution logic
        // This would implement portfolio rebalancing
        success = true;
    }
    
    /**
     * @dev Get daily withdrawn amount for a token
     * @param token Token address
     * @return amount Amount withdrawn today
     */
    function _getDailyWithdrawn(address token) internal view returns (uint256 amount) {
        if (block.timestamp > lastWithdrawal[token] + 1 days) {
            return 0;
        }
        // In production, would track daily withdrawal amounts
        return 0;
    }
    
    // ===== EMERGENCY FUNCTIONS =====
    
    /**
     * @dev Emergency transfer (bypasses normal controls)
     * @param token Token address
     * @param amount Transfer amount
     * @param reason Transfer reason
     */
    function emergencyTransfer(
        address token,
        uint256 amount,
        string calldata reason
    ) external override nonReentrant onlyRole(EMERGENCY_ADMIN_ROLE) {
        require(policy.emergencyMode, "Treasury: Emergency mode not active");
        require(amount > 0, "Treasury: Invalid amount");
        
        treasuryBalances[token] = treasuryBalances[token].sub(amount);
        totalTreasuryValue = totalTreasuryValue.sub(amount);
        
        if (token == address(0)) {
            (bool success, ) = policy.emergencyRecipient.call{value: amount}("");
            require(success, "Treasury: Emergency transfer failed");
        } else {
            IERC20(token).safeTransfer(policy.emergencyRecipient, amount);
        }
        
        emit TreasuryWithdrawal(token, amount, policy.emergencyRecipient, reason);
    }
    
    /**
     * @dev Activate emergency mode
     * @param recipient Emergency fund recipient
     * @param reason Activation reason
     */
    function activateEmergencyMode(address recipient, string calldata reason) 
        external override onlyRole(EMERGENCY_ADMIN_ROLE) 
    {
        policy.emergencyMode = true;
        policy.emergencyRecipient = recipient;
        _pause();
    }
    
    function deactivateEmergencyMode() external onlyRole(EMERGENCY_ADMIN_ROLE) {
        policy.emergencyMode = false;
        _unpause();
    }
    
    // ===== POLICY MANAGEMENT =====
    
    /**
     * @dev Update treasury policy
     * @param newPolicy New policy configuration
     */
    function updatePolicy(TreasuryPolicy calldata newPolicy) 
        external onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        TreasuryPolicy oldPolicy = policy;
        policy = newPolicy;
        
        emit TreasuryPolicyUpdated(oldPolicy, newPolicy, msg.sender);
    }
    
    /**
     * @dev Set investment limits for an asset
     * @param asset Asset address
     * @param maxAllocation Maximum allocation (basis points)
     */
    function setInvestmentLimit(address asset, uint256 maxAllocation) 
        external onlyRole(TREASURY_MANAGER_ROLE) 
    {
        // Implementation would store asset-specific limits
    }
    
    // ===== VIEW FUNCTIONS =====
    
    function getTreasuryBalance(address token) external view override returns (uint256) {
        return treasuryBalances[token];
    }
    
    function getTotalTreasuryValue() external view override returns (uint256) {
        return totalTreasuryValue;
    }
    
    function getOperation(bytes32 operationId) external view override returns (TreasuryOperation memory) {
        return operations[operationId];
    }
    
    function getInvestment(bytes32 positionId) external view override returns (InvestmentPosition memory) {
        return investments[positionId];
    }
    
    function getPolicy() external view override returns (TreasuryPolicy memory) {
        return policy;
    }
    
    function getSupportedTokensCount() external view returns (uint256) {
        return supportedTokens.length;
    }
    
    function getInvestmentCount() external view returns (uint256) {
        uint256 count = 0;
        for (uint256 i = 0; i < supportedTokens.length; i++) {
            // Count investments per token (simplified)
            count++;
        }
        return count;
    }
    
    // ===== RECEIVE FUNCTIONS =====
    
    receive() external payable {
        treasuryBalances[address(0)] = treasuryBalances[address(0)].add(msg.value);
        totalTreasuryValue = totalTreasuryValue.add(msg.value);
        emit TreasuryDeposit(address(0), msg.value, msg.sender, "Direct transfer");
    }
    
    // ===== OVERRIDES =====
    
    function pause(string calldata reason) external onlyRole(TREASURY_MANAGER_ROLE) {
        _pause();
    }
    
    function unpause(string calldata reason) external onlyRole(TREASURY_MANAGER_ROLE) {
        _unpause();
    }
}
