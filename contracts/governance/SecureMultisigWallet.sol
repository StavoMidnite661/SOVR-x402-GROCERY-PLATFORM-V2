// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";

/**
 * @title ISecureMultisigWallet
 * @dev Interface for secure multisig wallet with owner uniqueness
 */
interface ISecureMultisigWallet {
    struct Transaction {
        bytes32 id;
        address to;
        uint256 value;
        bytes data;
        string description;
        uint256 confirmations;
        uint256 requiredConfirmations;
        address proposer;
        uint256 createdAt;
        bool executed;
        bytes32 executionHash;
    }
    
    struct Confirmation {
        bytes32 transactionId;
        address owner;
        uint256 timestamp;
        bytes signature;
    }
    
    event TransactionProposed(
        bytes32 indexed transactionId,
        address indexed proposer,
        address to,
        uint256 value,
        string description
    );
    
    event TransactionConfirmed(
        bytes32 indexed transactionId,
        address indexed owner,
        uint256 confirmations,
        bytes signature
    );
    
    event TransactionExecuted(
        bytes32 indexed transactionId,
        address indexed executor,
        bool success,
        bytes returnData
    );
    
    event OwnerAdded(address indexed newOwner, address indexed addedBy);
    event OwnerRemoved(address indexed removedOwner, address indexed removedBy);
    event ThresholdChanged(uint256 oldThreshold, uint256 newThreshold, address indexed changedBy);
    
    // Core functions
    function proposeTransaction(
        address to,
        uint256 value,
        bytes calldata data,
        string calldata description
    ) external returns (bytes32 transactionId);
    
    function confirmTransaction(
        bytes32 transactionId,
        bytes calldata signature
    ) external;
    
    function executeTransaction(bytes32 transactionId) external payable returns (bool success, bytes memory returnData);
    
    function confirmAndExecuteTransaction(
        bytes32 transactionId,
        bytes calldata signature
    ) external payable returns (bool success, bytes memory returnData);
    
    function batchExecuteTransactions(bytes32[] calldata transactionIds) 
        external payable returns (bool[] memory successes);
    
    // Owner management
    function addOwner(address newOwner, uint256 newThreshold) external;
    function removeOwner(address ownerToRemove, uint256 newThreshold) external;
    function replaceOwner(address ownerToReplace, address newOwner) external;
    function changeThreshold(uint256 newThreshold) external;
    
    // View functions
    function getTransaction(bytes32 transactionId) external view returns (Transaction memory);
    function getConfirmation(bytes32 transactionId, address owner) external view returns (bool confirmed);
    function getTransactionConfirmations(bytes32 transactionId) external view returns (address[] memory confirmers);
    function isOwner(address account) external view returns (bool);
    function getOwners() external view returns (address[] memory);
    function getThreshold() external view returns (uint256);
    
    // Statistics
    function getTransactionCount() external view returns (uint256 total, uint256 executed, uint256 pending);
}

/**
 * @title SecureMultisigWallet
 * @dev Secure multisig wallet with owner uniqueness validation and access control
 * Prevents duplicate owners, zero-address owners, and enforces threshold ≥ 2 for sensitive actions
 */
contract SecureMultisigWallet is ISecureMultisigWallet, AccessControl, ReentrancyGuard, Pausable {
    using Address for address payable;
    
    // Constants
    bytes32 public constant OWNER_ROLE = keccak256("OWNER_ROLE");
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    
    // State
    address[] public owners;
    uint256 public threshold;
    uint256 public totalTransactions;
    uint256 public executedTransactions;
    uint256 public pendingTransactions;
    
    // Storage
    mapping(bytes32 => Transaction) public transactions;
    mapping(bytes32 => mapping(address => Confirmation)) public confirmations;
    mapping(address => bool) public isOwnerMap;
    mapping(bytes32 => bool) public executedTransactionsMap;
    mapping(address => uint256) public ownerIndices;
    
    // Configuration
    uint256 public constant MIN_THRESHOLD = 2;
    uint256 public constant MAX_THRESHOLD = 10;
    uint256 public constant MAX_OWNERS = 50;
    
    // Events
    event MultisigInitialized(address[] owners, uint256 threshold, address indexed initiator);
    event TransactionExecutionFailed(
        bytes32 indexed transactionId,
        string reason,
        address indexed executor
    );
    
    modifier onlyOwner() {
        require(isOwner(msg.sender), "Multisig: Not an owner");
        _;
    }
    
    modifier onlyOwnerOrAdmin() {
        require(isOwner(msg.sender) || hasRole(ADMIN_ROLE, msg.sender), "Multisig: Not authorized");
        _;
    }
    
    constructor(
        address[] memory initialOwners,
        uint256 initialThreshold
    ) {
        require(initialOwners.length > 0, "Multisig: No owners provided");
        require(initialThreshold > 0, "Multisig: Threshold cannot be 0");
        require(initialOwners.length >= initialThreshold, "Multisig: Owners < threshold");
        require(initialThreshold >= MIN_THRESHOLD, "Multisig: Threshold too low");
        require(initialThreshold <= MAX_THRESHOLD, "Multisig: Threshold too high");
        require(initialOwners.length <= MAX_OWNERS, "Multisig: Too many owners");
        
        // Set up roles
        _setupRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _setupRole(ADMIN_ROLE, msg.sender);
        
        // Validate owners
        for (uint256 i = 0; i < initialOwners.length; i++) {
            address owner = initialOwners[i];
            require(owner != address(0), "Multisig: Owner cannot be zero address");
            require(!isOwnerMap[owner], "Multisig: Duplicate owner");
            require(ownerIndices[owner] == 0, "Multisig: Duplicate owner detected");
            
            isOwnerMap[owner] = true;
            ownerIndices[owner] = i + 1; // 0 means not owner
            _setupRole(OWNER_ROLE, owner);
        }
        
        owners = initialOwners;
        threshold = initialThreshold;
        totalTransactions = 0;
        executedTransactions = 0;
        pendingTransactions = 0;
        
        emit MultisigInitialized(initialOwners, initialThreshold, msg.sender);
    }
    
    /**
     * @dev Propose a new transaction
     * @param to Target address
     * @param value ETH value to send
     * @param data Call data
     * @param description Transaction description
     * @return transactionId Unique transaction identifier
     */
    function proposeTransaction(
        address to,
        uint256 value,
        bytes calldata data,
        string calldata description
    ) external override nonReentrant whenNotPaused onlyOwner returns (bytes32 transactionId) {
        require(to != address(0), "Multisig: Invalid target");
        require(value >= 0, "Multisig: Invalid value");
        
        transactionId = keccak256(abi.encodePacked(
            to,
            value,
            keccak256(data),
            msg.sender,
            block.timestamp,
            block.number
        ));
        
        require(transactions[transactionId].id == bytes32(0), "Multisig: Transaction already exists");
        
        transactions[transactionId] = Transaction({
            id: transactionId,
            to: to,
            value: value,
            data: data,
            description: description,
            confirmations: 0,
            requiredConfirmations: threshold,
            proposer: msg.sender,
            createdAt: block.timestamp,
            executed: false,
            executionHash: bytes32(0)
        });
        
        totalTransactions++;
        pendingTransactions++;
        
        emit TransactionProposed(transactionId, msg.sender, to, value, description);
    }
    
    /**
     * @dev Confirm a transaction with signature
     * @param transactionId Transaction identifier
     * @param signature Owner's signature for the transaction
     */
    function confirmTransaction(
        bytes32 transactionId,
        bytes calldata signature
    ) external override nonReentrant whenNotPaused {
        require(isOwner(msg.sender), "Multisig: Not an owner");
        require(transactions[transactionId].id != bytes32(0), "Multisig: Transaction not found");
        require(!transactions[transactionId].executed, "Multisig: Transaction already executed");
        require(confirmations[transactionId][msg.sender].timestamp == 0, "Multisig: Already confirmed");
        
        // Verify signature
        bytes32 messageHash = keccak256(abi.encodePacked(
            "\x19Ethereum Signed Message:\n32",
            transactionId
        ));
        
        require(
            messageHash.recover(signature) == msg.sender,
            "Multisig: Invalid signature"
        );
        
        // Record confirmation
        confirmations[transactionId][msg.sender] = Confirmation({
            transactionId: transactionId,
            owner: msg.sender,
            timestamp: block.timestamp,
            signature: signature
        });
        
        transactions[transactionId].confirmations++;
        
        emit TransactionConfirmed(
            transactionId,
            msg.sender,
            transactions[transactionId].confirmations,
            signature
        );
    }
    
    /**
     * @dev Execute a transaction (requires sufficient confirmations)
     * @param transactionId Transaction identifier
     * @return success Whether execution was successful
     * @return returnData Return data from the call
     */
    function executeTransaction(bytes32 transactionId) 
        external payable override nonReentrant whenNotPaused 
        returns (bool success, bytes memory returnData) 
    {
        Transaction storage txn = transactions[transactionId];
        require(txn.id != bytes32(0), "Multisig: Transaction not found");
        require(txn.confirmations >= txn.requiredConfirmations, "Multisig: Insufficient confirmations");
        require(!txn.executed, "Multisig: Transaction already executed");
        require(!executedTransactionsMap[transactionId], "Multisig: Transaction already executed");
        
        txn.executed = true;
        executedTransactionsMap[transactionId] = true;
        executedTransactions++;
        pendingTransactions--;
        
        txn.executionHash = keccak256(abi.encodePacked(
            transactionId,
            block.timestamp,
            tx.gasprice
        ));
        
        uint256 gasStart = gasleft();
        
        // Execute transaction
        (success, returnData) = txn.to.call{value: txn.value}(txn.data);
        
        uint256 gasUsed = gasStart - gasleft();
        
        if (!success) {
            // Revert state on failure
            txn.executed = false;
            executedTransactions--;
            pendingTransactions++;
            executedTransactionsMap[transactionId] = false;
            
            emit TransactionExecutionFailed(
                transactionId,
                string(returnData),
                msg.sender
            );
        }
        
        emit TransactionExecuted(transactionId, msg.sender, success, returnData);
    }
    
    /**
     * @dev Confirm and execute transaction in one call
     * @param transactionId Transaction identifier
     * @param signature Owner's signature
     * @return success Whether execution was successful
     * @return returnData Return data from the call
     */
    function confirmAndExecuteTransaction(
        bytes32 transactionId,
        bytes calldata signature
    ) external payable override nonReentrant whenNotPaused 
        returns (bool success, bytes memory returnData) 
    {
        // First confirm
        confirmTransaction(transactionId, signature);
        
        // Then execute
        return executeTransaction(transactionId);
    }
    
    /**
     * @dev Execute multiple transactions in batch
     * @param transactionIds Array of transaction identifiers
     * @return successes Array of success flags
     */
    function batchExecuteTransactions(bytes32[] calldata transactionIds) 
        external payable override nonReentrant whenNotPaused 
        returns (bool[] memory successes) 
    {
        require(transactionIds.length > 0, "Multisig: Empty batch");
        require(transactionIds.length <= 20, "Multisig: Batch too large");
        
        successes = new bool[](transactionIds.length);
        
        for (uint256 i = 0; i < transactionIds.length; i++) {
            try this.executeTransaction{value: msg.value / transactionIds.length}(transactionIds[i]) 
                returns (bool success, bytes memory) 
            {
                successes[i] = success;
            } catch {
                successes[i] = false;
            }
        }
    }
    
    /**
     * @dev Add new owner (requires sufficient confirmations)
     * @param newOwner Address of new owner
     * @param newThreshold New threshold after adding owner
     */
    function addOwner(address newOwner, uint256 newThreshold) 
        external override whenNotPaused onlyOwnerOrAdmin 
    {
        require(newOwner != address(0), "Multisig: Invalid owner");
        require(!isOwnerMap[newOwner], "Multisig: Already an owner");
        require(owners.length < MAX_OWNERS, "Multisig: Too many owners");
        require(newThreshold >= MIN_THRESHOLD, "Multisig: Threshold too low");
        require(newThreshold <= owners.length + 1, "Multisig: Threshold too high");
        
        // Propose as transaction for owner management
        bytes32 txId = keccak256(abi.encodePacked(
            "ADD_OWNER",
            newOwner,
            newThreshold,
            block.timestamp
        ));
        
        if (owners.length > 1) {
            // Multiple owners - requires multisig approval
            require(transactions[txId].id == bytes32(0), "Multisig: Transaction already exists");
            
            transactions[txId] = Transaction({
                id: txId,
                to: address(this),
                value: 0,
                abi.encodeWithSignature("executeAddOwner(address,uint256)", newOwner, newThreshold),
                "Add owner and update threshold",
                0,
                threshold,
                msg.sender,
                block.timestamp,
                false,
                bytes32(0)
            });
            
            emit TransactionProposed(txId, msg.sender, address(this), 0, "Add owner and update threshold");
        } else {
            // Single owner - can execute directly
            _executeAddOwner(newOwner, newThreshold);
        }
    }
    
    /**
     * @dev Remove owner (requires sufficient confirmations)
     * @param ownerToRemove Address of owner to remove
     * @param newThreshold New threshold after removing owner
     */
    function removeOwner(address ownerToRemove, uint256 newThreshold) 
        external override whenNotPaused onlyOwnerOrAdmin 
    {
        require(isOwnerMap[ownerToRemove], "Multisig: Not an owner");
        require(owners.length > 1, "Multisig: Cannot remove last owner");
        require(newThreshold >= MIN_THRESHOLD, "Multisig: Threshold too low");
        require(newThreshold <= owners.length - 1, "Multisig: Threshold too high");
        
        bytes32 txId = keccak256(abi.encodePacked(
            "REMOVE_OWNER",
            ownerToRemove,
            newThreshold,
            block.timestamp
        ));
        
        if (owners.length > 1) {
            require(transactions[txId].id == bytes32(0), "Multisig: Transaction already exists");
            
            transactions[txId] = Transaction({
                id: txId,
                to: address(this),
                value: 0,
                abi.encodeWithSignature("executeRemoveOwner(address,uint256)", ownerToRemove, newThreshold),
                "Remove owner and update threshold",
                0,
                threshold,
                msg.sender,
                block.timestamp,
                false,
                bytes32(0)
            });
            
            emit TransactionProposed(txId, msg.sender, address(this), 0, "Remove owner and update threshold");
        } else {
            _executeRemoveOwner(ownerToRemove, newThreshold);
        }
    }
    
    /**
     * @dev Replace owner
     * @param ownerToReplace Owner to replace
     * @param newOwner New owner address
     */
    function replaceOwner(address ownerToReplace, address newOwner) 
        external override whenNotPaused onlyOwnerOrAdmin 
    {
        require(isOwnerMap[ownerToReplace], "Multisig: Owner not found");
        require(newOwner != address(0), "Multisig: Invalid new owner");
        require(!isOwnerMap[newOwner], "Multisig: New owner already exists");
        
        bytes32 txId = keccak256(abi.encodePacked(
            "REPLACE_OWNER",
            ownerToReplace,
            newOwner,
            block.timestamp
        ));
        
        transactions[txId] = Transaction({
            id: txId,
            to: address(this),
            value: 0,
            abi.encodeWithSignature("executeReplaceOwner(address,address)", ownerToReplace, newOwner),
            "Replace owner",
            0,
            threshold,
            msg.sender,
            block.timestamp,
            false,
            bytes32(0)
        });
        
        emit TransactionProposed(txId, msg.sender, address(this), 0, "Replace owner");
    }
    
    /**
     * @dev Change threshold
     * @param newThreshold New threshold
     */
    function changeThreshold(uint256 newThreshold) 
        external override whenNotPaused onlyOwnerOrAdmin 
    {
        require(newThreshold >= MIN_THRESHOLD, "Multisig: Threshold too low");
        require(newThreshold <= MAX_THRESHOLD, "Multisig: Threshold too high");
        require(newThreshold <= owners.length, "Multisig: Threshold > owners");
        
        uint256 oldThreshold = threshold;
        threshold = newThreshold;
        
        emit ThresholdChanged(oldThreshold, newThreshold, msg.sender);
    }
    
    // ===== INTERNAL FUNCTIONS =====
    
    /**
     * @dev Execute owner addition (internal)
     * @param newOwner New owner address
     * @param newThreshold New threshold
     */
    function _executeAddOwner(address newOwner, uint256 newThreshold) internal {
        require(!isOwnerMap[newOwner], "Multisig: Already an owner");
        
        isOwnerMap[newOwner] = true;
        ownerIndices[newOwner] = owners.length + 1;
        owners.push(newOwner);
        _setupRole(OWNER_ROLE, newOwner);
        
        threshold = newThreshold;
        
        emit OwnerAdded(newOwner, msg.sender);
    }
    
    /**
     * @dev Execute owner removal (internal)
     * @param ownerToRemove Owner to remove
     * @param newThreshold New threshold
     */
    function _executeRemoveOwner(address ownerToRemove, uint256 newThreshold) internal {
        require(isOwnerMap[ownerToRemove], "Multisig: Not an owner");
        
        isOwnerMap[ownerToRemove] = false;
        
        // Remove from owners array
        for (uint256 i = 0; i < owners.length; i++) {
            if (owners[i] == ownerToRemove) {
                owners[i] = owners[owners.length - 1];
                owners.pop();
                break;
            }
        }
        
        _revokeRole(OWNER_ROLE, ownerToRemove);
        threshold = newThreshold;
        
        emit OwnerRemoved(ownerToRemove, msg.sender);
    }
    
    /**
     * @dev Execute owner replacement (internal)
     * @param ownerToReplace Owner to replace
     * @param newOwner New owner address
     */
    function _executeReplaceOwner(address ownerToReplace, address newOwner) internal {
        require(isOwnerMap[ownerToReplace], "Multisig: Owner not found");
        require(!isOwnerMap[newOwner], "Multisig: New owner already exists");
        
        // Replace in owners array
        for (uint256 i = 0; i < owners.length; i++) {
            if (owners[i] == ownerToReplace) {
                owners[i] = newOwner;
                break;
            }
        }
        
        _revokeRole(OWNER_ROLE, ownerToReplace);
        isOwnerMap[ownerToReplace] = false;
        
        isOwnerMap[newOwner] = true;
        _setupRole(OWNER_ROLE, newOwner);
    }
    
    /**
     * @dev Execute pending multisig transactions (for administrative functions)
     * @param newOwner New owner (if applicable)
     * @param newThreshold New threshold (if applicable)
     * @param operation Operation type ("ADD", "REMOVE", "REPLACE")
     */
    function executeOwnerManagement(
        address newOwner,
        uint256 newThreshold,
        string calldata operation
    ) external whenNotPaused {
        bytes32 txId = keccak256(abi.encodePacked(operation, newOwner, newThreshold));
        Transaction storage txn = transactions[txId];
        require(txn.id != bytes32(0), "Multisig: Transaction not found");
        require(txn.confirmations >= txn.requiredConfirmations, "Multisig: Insufficient confirmations");
        require(!txn.executed, "Multisig: Transaction already executed");
        
        txn.executed = true;
        
        if (keccak256(bytes(operation)) == keccak256(bytes("ADD_OWNER"))) {
            _executeAddOwner(newOwner, newThreshold);
        } else if (keccak256(bytes(operation)) == keccak256(bytes("REMOVE_OWNER"))) {
            _executeRemoveOwner(newOwner, newThreshold);
        } else if (keccak256(bytes(operation)) == keccak256(bytes("REPLACE_OWNER"))) {
            _executeReplaceOwner(newOwner, address(uint160(newThreshold))); // Note: This is a simplified approach
        }
        
        emit TransactionExecuted(txId, msg.sender, true, "");
    }
    
    // ===== VIEW FUNCTIONS =====
    
    function getTransaction(bytes32 transactionId) 
        external view override returns (Transaction memory) 
    {
        return transactions[transactionId];
    }
    
    function getConfirmation(bytes32 transactionId, address owner) 
        external view override returns (bool confirmed) 
    {
        return confirmations[transactionId][owner].timestamp != 0;
    }
    
    function getTransactionConfirmations(bytes32 transactionId) 
        external view override returns (address[] memory confirmers) 
    {
        confirmers = new address[](transactions[transactionId].confirmations);
        uint256 count = 0;
        
        for (uint256 i = 0; i < owners.length; i++) {
            if (confirmations[transactionId][owners[i]].timestamp != 0) {
                confirmers[count] = owners[i];
                count++;
            }
        }
    }
    
    function isOwner(address account) public view override returns (bool) {
        return isOwnerMap[account];
    }
    
    function getOwners() external view override returns (address[] memory) {
        return owners;
    }
    
    function getThreshold() external view override returns (uint256) {
        return threshold;
    }
    
    function getTransactionCount() 
        external view override returns (uint256 total, uint256 executed, uint256 pending) 
    {
        return (totalTransactions, executedTransactions, pendingTransactions);
    }
    
    /**
     * @dev Check if transaction requires more confirmations
     * @param transactionId Transaction identifier
     * @return remaining Number of confirmations still needed
     */
    function getRemainingConfirmations(bytes32 transactionId) 
        external view returns (uint256 remaining) 
    {
        Transaction storage txn = transactions[transactionId];
        if (txn.id == bytes32(0) || txn.executed) {
            return 0;
        }
        
        uint256 currentConfirmations = 0;
        for (uint256 i = 0; i < owners.length; i++) {
            if (confirmations[transactionId][owners[i]].timestamp != 0) {
                currentConfirmations++;
            }
        }
        
        if (currentConfirmations >= txn.requiredConfirmations) {
            return 0;
        }
        
        return txn.requiredConfirmations - currentConfirmations;
    }
    
    /**
     * @dev Get pending transactions
     * @return pendingIds Array of pending transaction IDs
     */
    function getPendingTransactions() external view returns (bytes32[] memory pendingIds) {
        // This is a simplified implementation
        // In production, you'd maintain a list of pending transactions
        pendingIds = new bytes32[](pendingTransactions);
        // Implementation would populate this array
    }
    
    // ===== ADMIN FUNCTIONS =====
    
    function pause(string calldata reason) external onlyOwnerOrAdmin {
        _pause();
    }
    
    function unpause(string calldata reason) external onlyOwnerOrAdmin {
        _unpause();
    }
    
    function grantAdminRole(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        grantRole(ADMIN_ROLE, account);
    }
    
    function revokeAdminRole(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        revokeRole(ADMIN_ROLE, account);
    }
    
    // ===== RECEIVE FUNCTIONS =====
    
    receive() external payable {
        // Allow receiving ETH
    }
}
