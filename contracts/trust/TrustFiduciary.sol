// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";

/**
 * @title ITrustFiduciary
 * @dev Interface for trust and fiduciary logic contracts
 */
interface ITrustFiduciary {
    enum EscrowStatus {
        PENDING,
        ACTIVE,
        RELEASED,
        CANCELLED,
        EXPIRED
    }
    
    enum FeeType {
        PLATFORM_FEE,
        SETTLEMENT_FEE,
        BRIDGE_FEE,
        CUSTODY_FEE
    }
    
    struct EscrowRecord {
        bytes32 escrowId;
        address payer;
        address payee;
        address token;
        uint256 amount;
        uint256 releaseTime;
        EscrowStatus status;
        bytes32 conditions; // Hash of release conditions
        address conditionsValidator;
        string metadata;
        uint256 createdAt;
    }
    
    struct FeeDistribution {
        FeeType feeType;
        address recipient;
        uint256 percentage; // Basis points (10000 = 100%)
        uint256 fixedAmount;
        bool active;
    }
    
    struct TreasuryRecord {
        address token;
        uint256 balance;
        uint256 totalDeposits;
        uint256 totalWithdrawals;
        uint256 lastUpdate;
    }
    
    event EscrowCreated(
        bytes32 indexed escrowId,
        address indexed payer,
        address indexed payee,
        address token,
        uint256 amount
    );
    
    event EscrowReleased(
        bytes32 indexed escrowId,
        address indexed payee,
        uint256 amount,
        string reason
    );
    
    event EscrowCancelled(
        bytes32 indexed escrowId,
        address indexed payer,
        uint256 amount,
        string reason
    );
    
    event FeeDistributed(
        FeeType indexed feeType,
        address indexed recipient,
        uint256 amount,
        uint256 indexed transactionId
    );
    
    event TreasuryDeposit(
        address indexed token,
        address indexed from,
        uint256 amount
    );
    
    event TreasuryWithdrawal(
        address indexed token,
        address indexed to,
        uint256 amount,
        string reason
    );
    
    // Escrow functions
    function createEscrow(
        bytes32 escrowId,
        address payee,
        address token,
        uint256 amount,
        uint256 releaseTime,
        bytes32 conditions,
        address conditionsValidator,
        string calldata metadata
    ) external returns (bytes32);
    
    function releaseEscrow(
        bytes32 escrowId,
        bytes calldata conditionsProof,
        string calldata reason
    ) external;
    
    function cancelEscrow(
        bytes32 escrowId,
        string calldata reason
    ) external;
    
    function claimExpiredEscrow(bytes32 escrowId) external;
    
    // Fee distribution functions
    function distributeFees(
        FeeType feeType,
        uint256 amount,
        bytes32 transactionId
    ) external returns (uint256[] memory distributedAmounts);
    
    function addFeeRecipient(
        FeeType feeType,
        address recipient,
        uint256 percentage,
        uint256 fixedAmount
    ) external;
    
    function removeFeeRecipient(FeeType feeType, address recipient) external;
    
    // Treasury functions
    function depositToTreasury(
        address token,
        uint256 amount,
        string calldata reason
    ) external;
    
    function withdrawFromTreasury(
        address token,
        uint256 amount,
        address to,
        string calldata reason
    ) external;
    
    function emergencyWithdraw(
        address token,
        uint256 amount,
        string calldata reason
    ) external;
    
    // View functions
    function getEscrow(bytes32 escrowId) external view returns (EscrowRecord memory);
    function getTreasuryBalance(address token) external view returns (uint256);
    function getFeeRecipients(FeeType feeType) external view returns (FeeDistribution[] memory);
    function calculateFeeDistribution(
        FeeType feeType,
        uint256 amount
    ) external view returns (uint256[] memory amounts, address[] memory recipients);
}

/**
 * @title TrustFiduciary
 * @dev Trust and fiduciary logic contract for escrow and fee distribution
 */
contract TrustFiduciary is ITrustFiduciary, AccessControl, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;
    using EnumerableSet for EnumerableSet.AddressSet;
    
    // Roles
    bytes32 public constant FIDUCIARY_ROLE = keccak256("FIDUCIARY_ROLE");
    bytes32 public constant TREASURY_ROLE = keccak256("TREASURY_ROLE");
    bytes32 public constant CONDITIONS_VALIDATOR_ROLE = keccak256("CONDITIONS_VALIDATOR_ROLE");
    
    // Escrow management
    mapping(bytes32 => EscrowRecord) public escrows;
    mapping(address => EnumerableSet.Bytes32Set) private payerEscrows;
    mapping(address => EnumerableSet.Bytes32Set) private payeeEscrows;
    mapping(bytes32 => bool) public conditionsValidated;
    
    // Fee distribution
    mapping(FeeType => FeeDistribution[]) public feeRecipients;
    mapping(address => mapping(FeeType => uint256)) public recipientAllocations;
    uint256 public totalFeePercentage; // Basis points
    
    // Treasury management
    mapping(address => TreasuryRecord) public treasuryBalances;
    EnumerableSet.AddressSet public supportedTokens;
    
    // Rate limits and circuit breakers
    mapping(address => uint256) public withdrawalLimits;
    mapping(address => uint256) public dailyWithdrawals;
    uint256 public dailyWithdrawalLimit;
    uint256 public lastWithdrawalReset;
    bool public circuitBreakerActive;
    
    // Constants
    uint256 public constant MAX_FEE_PERCENTAGE = 10000; // 100%
    uint256 public constant MAX_ESCROW_DURATION = 365 days;
    uint256 public constant EMERGENCY_WITHDRAWAL_DELAY = 24 hours;
    
    // Events
    event EscrowConditionValidated(
        bytes32 indexed escrowId,
        bool indexed approved,
        address indexed validator
    );
    
    event WithdrawalLimitUpdated(
        address indexed token,
        uint256 newLimit,
        address indexed admin
    );
    
    event CircuitBreakerTriggered(
        string reason,
        address indexed triggeredBy,
        uint256 timestamp
    );
    
    constructor() {
        _setupRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _setupRole(FIDUCIARY_ROLE, msg.sender);
        _setupRole(TREASURY_ROLE, msg.sender);
        _setupRole(CONDITIONS_VALIDATOR_ROLE, msg.sender);
        
        // Set default daily withdrawal limit
        dailyWithdrawalLimit = 1000000 * 10**18; // 1M tokens default
        lastWithdrawalReset = block.timestamp;
    }
    
    // ===== ESCROW FUNCTIONS =====
    
    /**
     * @dev Create a new escrow
     * @param escrowId Unique escrow identifier
     * @param payee Address to receive funds
     * @param token ERC-20 token address
     * @param amount Amount to escrow
     * @param releaseTime Time when funds can be released
     * @param conditions Hash of release conditions
     * @param conditionsValidator Address that validates conditions
     * @param metadata Additional metadata
     * @return escrowId_ The escrow identifier
     */
    function createEscrow(
        bytes32 escrowId,
        address payee,
        address token,
        uint256 amount,
        uint256 releaseTime,
        bytes32 conditions,
        address conditionsValidator,
        string calldata metadata
    ) external override nonReentrant whenNotPaused returns (bytes32 escrowId_) {
        require(escrowId != bytes32(0), "Trust: Invalid escrow ID");
        require(escrows[escrowId].escrowId == bytes32(0), "Trust: Escrow already exists");
        require(payee != address(0), "Trust: Invalid payee");
        require(token != address(0), "Trust: Invalid token");
        require(amount > 0, "Trust: Invalid amount");
        require(releaseTime > block.timestamp, "Trust: Invalid release time");
        require(releaseTime <= block.timestamp + MAX_ESCROW_DURATION, "Trust: Release time too far");
        
        escrowId_ = escrowId;
        
        // Transfer funds to escrow
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        
        // Create escrow record
        escrows[escrowId] = EscrowRecord({
            escrowId: escrowId,
            payer: msg.sender,
            payee: payee,
            token: token,
            amount: amount,
            releaseTime: releaseTime,
            status: EscrowStatus.PENDING,
            conditions: conditions,
            conditionsValidator: conditionsValidator,
            metadata: metadata,
            createdAt: block.timestamp
        });
        
        // Track escrow relationships
        payerEscrows[msg.sender].add(escrowId);
        payeeEscrows[payee].add(escrowId);
        
        emit EscrowCreated(escrowId, msg.sender, payee, token, amount);
    }
    
    /**
     * @dev Release escrow funds to payee
     * @param escrowId Escrow identifier
     * @param conditionsProof Proof that conditions are met
     * @param reason Release reason
     */
    function releaseEscrow(
        bytes32 escrowId,
        bytes calldata conditionsProof,
        string calldata reason
    ) external override nonReentrant whenNotPaused {
        EscrowRecord storage escrow = escrows[escrowId];
        require(escrow.escrowId != bytes32(0), "Trust: Escrow not found");
        require(escrow.status == EscrowStatus.PENDING, "Trust: Invalid escrow status");
        
        // Check authorization (payer, payee, or fiduciary)
        bool authorized = msg.sender == escrow.payer || 
                         msg.sender == escrow.payee || 
                         hasRole(FIDUCIARY_ROLE, msg.sender);
        require(authorized, "Trust: Unauthorized release");
        
        // Check if conditions are met
        if (escrow.conditions != bytes32(0)) {
            require(hasRole(CONDITIONS_VALIDATOR_ROLE, escrow.conditionsValidator), "Trust: Invalid validator");
            bool conditionsMet = _verifyConditions(escrow.conditions, conditionsProof);
            require(conditionsMet, "Trust: Conditions not met");
        }
        
        // Update escrow status
        escrow.status = EscrowStatus.RELEASED;
        
        // Transfer funds to payee
        IERC20(escrow.token).safeTransfer(escrow.payee, escrow.amount);
        
        emit EscrowReleased(escrowId, escrow.payee, escrow.amount, reason);
    }
    
    /**
     * @dev Cancel escrow (refund to payer)
     * @param escrowId Escrow identifier
     * @param reason Cancellation reason
     */
    function cancelEscrow(
        bytes32 escrowId,
        string calldata reason
    ) external override nonReentrant whenNotPaused {
        EscrowRecord storage escrow = escrows[escrowId];
        require(escrow.escrowId != bytes32(0), "Trust: Escrow not found");
        require(escrow.status == EscrowStatus.PENDING, "Trust: Invalid escrow status");
        require(msg.sender == escrow.payer || hasRole(FIDUCIARY_ROLE, msg.sender), "Trust: Unauthorized cancellation");
        
        escrow.status = EscrowStatus.CANCELLED;
        
        // Refund funds to payer
        IERC20(escrow.token).safeTransfer(escrow.payer, escrow.amount);
        
        emit EscrowCancelled(escrowId, escrow.payer, escrow.amount, reason);
    }
    
    /**
     * @dev Claim expired escrow (refund to payer)
     * @param escrowId Escrow identifier
     */
    function claimExpiredEscrow(bytes32 escrowId) external override nonReentrant whenNotPaused {
        EscrowRecord storage escrow = escrows[escrowId];
        require(escrow.escrowId != bytes32(0), "Trust: Escrow not found");
        require(escrow.status == EscrowStatus.PENDING, "Trust: Invalid escrow status");
        require(block.timestamp > escrow.releaseTime, "Trust: Escrow not expired");
        require(msg.sender == escrow.payer, "Trust: Only payer can claim expired escrow");
        
        escrow.status = EscrowStatus.EXPIRED;
        
        // Refund funds to payer
        IERC20(escrow.token).safeTransfer(escrow.payer, escrow.amount);
        
        emit EscrowCancelled(escrowId, escrow.payer, escrow.amount, "Expired");
    }
    
    // ===== FEE DISTRIBUTION FUNCTIONS =====
    
    /**
     * @dev Distribute fees according to configured recipients
     * @param feeType Type of fee
     * @param amount Total fee amount to distribute
     * @param transactionId Transaction identifier for tracking
     * @return distributedAmounts Array of distributed amounts
     */
    function distributeFees(
        FeeType feeType,
        uint256 amount,
        bytes32 transactionId
    ) external override nonReentrant whenNotPaused onlyRole(FIDUCIARY_ROLE) returns (uint256[] memory distributedAmounts) {
        require(amount > 0, "Trust: Invalid fee amount");
        
        FeeDistribution[] storage recipients = feeRecipients[feeType];
        distributedAmounts = new uint256[](recipients.length);
        
        uint256 totalToDistribute = 0;
        
        // Calculate distributions
        for (uint256 i = 0; i < recipients.length; i++) {
            if (!recipients[i].active) continue;
            
            uint256 distribution = 0;
            
            if (recipients[i].percentage > 0) {
                distribution = (amount * recipients[i].percentage) / 10000;
            }
            
            if (recipients[i].fixedAmount > 0) {
                distribution += recipients[i].fixedAmount;
            }
            
            distributedAmounts[i] = distribution;
            totalToDistribute += distribution;
        }
        
        require(totalToDistribute <= amount, "Trust: Distribution exceeds total amount");
        
        // Execute distributions
        for (uint256 i = 0; i < recipients.length; i++) {
            if (distributedAmounts[i] > 0 && recipients[i].active) {
                IERC20(0x0000000000000000000000000000000000000000).safeTransferFrom(
                    msg.sender,
                    recipients[i].recipient,
                    distributedAmounts[i]
                );
                
                emit FeeDistributed(feeType, recipients[i].recipient, distributedAmounts[i], uint256(transactionId));
            }
        }
    }
    
    /**
     * @dev Add fee recipient
     * @param feeType Type of fee
     * @param recipient Fee recipient address
     * @param percentage Percentage of fee (basis points)
     * @param fixedAmount Fixed amount per transaction
     */
    function addFeeRecipient(
        FeeType feeType,
        address recipient,
        uint256 percentage,
        uint256 fixedAmount
    ) external override onlyRole(DEFAULT_ADMIN_ROLE) {
        require(recipient != address(0), "Trust: Invalid recipient");
        require(percentage <= MAX_FEE_PERCENTAGE, "Trust: Invalid percentage");
        
        FeeDistribution memory newDistribution = FeeDistribution({
            feeType: feeType,
            recipient: recipient,
            percentage: percentage,
            fixedAmount: fixedAmount,
            active: true
        });
        
        feeRecipients[feeType].push(newDistribution);
        
        // Update total percentage
        totalFeePercentage += percentage;
        require(totalFeePercentage <= MAX_FEE_PERCENTAGE, "Trust: Total percentage exceeds limit");
    }
    
    /**
     * @dev Remove fee recipient
     * @param feeType Type of fee
     * @param recipient Fee recipient address
     */
    function removeFeeRecipient(FeeType feeType, address recipient) 
        external override onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        FeeDistribution[] storage recipients = feeRecipients[feeType];
        
        for (uint256 i = 0; i < recipients.length; i++) {
            if (recipients[i].recipient == recipient) {
                totalFeePercentage -= recipients[i].percentage;
                recipients[i].active = false;
                break;
            }
        }
    }
    
    // ===== TREASURY FUNCTIONS =====
    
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
    ) external override nonReentrant whenNotPaused {
        require(supportedTokens.contains(token), "Trust: Unsupported token");
        require(amount > 0, "Trust: Invalid amount");
        
        // Transfer funds
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        
        // Update treasury record
        TreasuryRecord storage record = treasuryBalances[token];
        record.balance += amount;
        record.totalDeposits += amount;
        record.lastUpdate = block.timestamp;
        
        emit TreasuryDeposit(token, msg.sender, amount);
    }
    
    /**
     * @dev Withdraw funds from treasury
     * @param token Token address
     * @param amount Amount to withdraw
     * @param to Recipient address
     * @param reason Withdrawal reason
     */
    function withdrawFromTreasury(
        address token,
        uint256 amount,
        address to,
        string calldata reason
    ) external override nonReentrant whenNotPaused onlyRole(TREASURY_ROLE) {
        require(supportedTokens.contains(token), "Trust: Unsupported token");
        require(amount > 0, "Trust: Invalid amount");
        require(to != address(0), "Trust: Invalid recipient");
        
        TreasuryRecord storage record = treasuryBalances[token];
        require(record.balance >= amount, "Trust: Insufficient treasury balance");
        
        // Check withdrawal limits
        require(amount <= withdrawalLimits[token], "Trust: Exceeds withdrawal limit");
        
        // Check daily limits
        _checkDailyWithdrawalLimit(amount);
        
        // Update treasury record
        record.balance -= amount;
        record.totalWithdrawals += amount;
        record.lastUpdate = block.timestamp;
        
        // Transfer funds
        IERC20(token).safeTransfer(to, amount);
        
        emit TreasuryWithdrawal(token, to, amount, reason);
    }
    
    /**
     * @dev Emergency withdrawal (with delay)
     * @param token Token address
     * @param amount Amount to withdraw
     * @param reason Withdrawal reason
     */
    function emergencyWithdraw(
        address token,
        uint256 amount,
        string calldata reason
    ) external override nonReentrant onlyRole(DEFAULT_ADMIN_ROLE) {
        require(block.timestamp >= _getEmergencyDelay(), "Trust: Emergency withdrawal delay active");
        require(amount > 0, "Trust: Invalid amount");
        
        TreasuryRecord storage record = treasuryBalances[token];
        require(record.balance >= amount, "Trust: Insufficient balance");
        
        // Update treasury record
        record.balance -= amount;
        record.lastUpdate = block.timestamp;
        
        // Transfer to admin
        IERC20(token).safeTransfer(msg.sender, amount);
        
        emit TreasuryWithdrawal(token, msg.sender, amount, reason);
    }
    
    // ===== INTERNAL FUNCTIONS =====
    
    /**
     * @dev Verify escrow conditions
     * @param conditions Hash of conditions
     * @param proof Conditions proof
     * @return verified Whether conditions are verified
     */
    function _verifyConditions(bytes32 conditions, bytes calldata proof) internal pure returns (bool verified) {
        // Simplified condition verification
        // In production, this would implement complex condition logic
        return proof.length > 0;
    }
    
    /**
     * @dev Check daily withdrawal limits
     * @param amount Amount to check
     */
    function _checkDailyWithdrawalLimit(uint256 amount) internal {
        // Reset daily counter if needed
        if (block.timestamp > lastWithdrawalReset + 1 days) {
            dailyWithdrawals[msg.sender] = 0;
            lastWithdrawalReset = block.timestamp;
        }
        
        require(dailyWithdrawals[msg.sender] + amount <= dailyWithdrawalLimit, "Trust: Exceeds daily limit");
        dailyWithdrawals[msg.sender] += amount;
    }
    
    /**
     * @dev Get emergency withdrawal delay timestamp
     */
    function _getEmergencyDelay() internal view returns (uint256) {
        return block.timestamp + EMERGENCY_WITHDRAWAL_DELAY;
    }
    
    // ===== ADMINISTRATIVE FUNCTIONS =====
    
    function addSupportedToken(address token) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(token != address(0), "Trust: Invalid token");
        require(supportedTokens.add(token), "Trust: Token already supported");
    }
    
    function removeSupportedToken(address token) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(supportedTokens.remove(token), "Trust: Token not supported");
    }
    
    function setWithdrawalLimit(address token, uint256 limit) 
        external onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        withdrawalLimits[token] = limit;
        emit WithdrawalLimitUpdated(token, limit, msg.sender);
    }
    
    function setDailyWithdrawalLimit(uint256 limit) 
        external onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        dailyWithdrawalLimit = limit;
    }
    
    function triggerCircuitBreaker(string calldata reason) 
        external onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        circuitBreakerActive = true;
        _pause();
        
        emit CircuitBreakerTriggered(reason, msg.sender, block.timestamp);
    }
    
    function resetCircuitBreaker() external onlyRole(DEFAULT_ADMIN_ROLE) {
        circuitBreakerActive = false;
        _unpause();
    }
    
    // ===== VIEW FUNCTIONS =====
    
    function getEscrow(bytes32 escrowId) external view override returns (EscrowRecord memory) {
        return escrows[escrowId];
    }
    
    function getTreasuryBalance(address token) external view override returns (uint256) {
        return treasuryBalances[token].balance;
    }
    
    function getFeeRecipients(FeeType feeType) 
        external view override returns (FeeDistribution[] memory) 
    {
        return feeRecipients[feeType];
    }
    
    function calculateFeeDistribution(
        FeeType feeType,
        uint256 amount
    ) external view override returns (uint256[] memory amounts, address[] memory recipients) {
        FeeDistribution[] storage distributions = feeRecipients[feeType];
        amounts = new uint256[](distributions.length);
        recipients = new address[](distributions.length);
        
        for (uint256 i = 0; i < distributions.length; i++) {
            if (distributions[i].active) {
                recipients[i] = distributions[i].recipient;
                
                uint256 distribution = 0;
                if (distributions[i].percentage > 0) {
                    distribution = (amount * distributions[i].percentage) / 10000;
                }
                if (distributions[i].fixedAmount > 0) {
                    distribution += distributions[i].fixedAmount;
                }
                
                amounts[i] = distribution;
            }
        }
    }
    
    function getPayerEscrowCount(address payer) external view returns (uint256) {
        return payerEscrows[payer].length();
    }
    
    function getPayeeEscrowCount(address payee) external view returns (uint256) {
        return payeeEscrows[payee].length();
    }
    
    function getTreasuryRecord(address token) external view returns (TreasuryRecord memory) {
        return treasuryBalances[token];
    }
}
