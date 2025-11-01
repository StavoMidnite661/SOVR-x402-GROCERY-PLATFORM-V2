// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "../interfaces/IMultiSig.sol";

/**
 * @title MultiSigBase
 * @dev Abstract base contract for multi-signature governance
 */
abstract contract MultiSigBase is IMultiSig {
    address[] public owners;
    mapping(address => bool) public isOwner;
    mapping(uint256 => Transaction) public transactions;
    uint256 public transactionCount;
    uint256 public immutable requiredConfirmations;
    uint256 public immutable maxDelay;
    
    uint256 public emergencyDelay = 0;
    bool public emergencyMode = false;
    mapping(string => uint256) public lastEmergencyAction;
    
    modifier onlyOwner() {
        require(isOwner[msg.sender], "Not an owner");
        _;
    }
    
    modifier validTransaction(uint256 _id) {
        require(_id < transactionCount, "Invalid transaction");
        require(transactions[_id].status == TransactionStatus.PENDING, "Not pending");
        _;
    }
    
    modifier notExecuted(uint256 _id) {
        require(transactions[_id].status != TransactionStatus.EXECUTED, "Already executed");
        _;
    }
    
    modifier checkDelay(uint256 _delay) {
        require(_delay >= emergencyDelay, "Delay too short");
        require(_delay <= maxDelay, "Delay too long");
        _;
    }
    
    constructor(
        address[] memory _owners,
        uint256 _requiredConfirmations,
        uint256 _maxDelay
    ) {
        require(_owners.length > 0, "No owners");
        require(_requiredConfirmations > 0, "Invalid confirmations");
        require(_requiredConfirmations <= _owners.length, "Too many confirmations");
        require(_maxDelay > 0, "Invalid max delay");
        
        owners = _owners;
        requiredConfirmations = _requiredConfirmations;
        maxDelay = _maxDelay;
        
        for (uint256 i = 0; i < _owners.length; i++) {
            require(_owners[i] != address(0), "Invalid owner");
            require(!isOwner[_owners[i]], "Duplicate owner");
            isOwner[_owners[i]] = true;
        }
    }
    
    function proposeTransaction(
        address _target,
        uint256 _value,
        bytes memory _data,
        string memory _description
    ) public override onlyOwner returns (uint256) {
        require(_target != address(0), "Invalid target");
        
        uint256 id = transactionCount++;
        
        transactions[id] = Transaction({
            id: id,
            target: _target,
            value: _value,
            data: _data,
            description: _description,
            confirmations: 0,
            timestamp: block.timestamp,
            status: TransactionStatus.PENDING,
            confirmers: new address[](0)
        });
        
        emit TransactionProposed(id, msg.sender, _description);
        
        return id;
    }
    
    function confirmTransaction(uint256 _id) 
        public 
        override 
        onlyOwner 
        validTransaction(_id) 
        notExecuted(_id) 
    {
        Transaction storage transaction = transactions[_id];
        
        // Check if already confirmed
        for (uint256 i = 0; i < transaction.confirmers.length; i++) {
            require(transaction.confirmers[i] != msg.sender, "Already confirmed");
        }
        
        transaction.confirmers.push(msg.sender);
        transaction.confirmations++;
        
        emit TransactionConfirmed(_id, msg.sender);
        
        if (transaction.confirmations >= requiredConfirmations) {
            transactions[_id].status = TransactionStatus.CONFIRMED;
        }
    }
    
    function executeTransaction(uint256 _id) 
        public 
        override 
        onlyOwner 
        validTransaction(_id) 
    {
        Transaction storage transaction = transactions[_id];
        
        require(transaction.status == TransactionStatus.CONFIRMED, "Not confirmed");
        
        if (emergencyMode) {
            require(block.timestamp >= transaction.timestamp + emergencyDelay, "Emergency delay active");
        } else {
            require(block.timestamp >= transaction.timestamp + maxDelay, "Delay not met");
        }
        
        transaction.status = TransactionStatus.EXECUTED;
        
        (bool success, ) = transaction.target.call{value: transaction.value}(transaction.data);
        require(success, "Execution failed");
        
        emit TransactionExecuted(_id, msg.sender);
    }
    
    function cancelTransaction(uint256 _id) 
        public 
        override 
        onlyOwner 
        validTransaction(_id) 
        notExecuted(_id) 
    {
        transactions[_id].status = TransactionStatus.CANCELLED;
        emit TransactionCancelled(_id, msg.sender);
    }
    
    function triggerEmergencyAction(
        string memory _actionType,
        string memory _reason,
        bytes memory _data
    ) public override onlyOwner {
        require(emergencyMode || block.timestamp >= lastEmergencyAction[_actionType] + 3600, 
                "Emergency action too recent");
        
        emergencyMode = true;
        lastEmergencyAction[_actionType] = block.timestamp;
        
        emit EmergencyActionTriggered(_actionType, msg.sender, _reason);
        
        if (_data.length > 0) {
            (bool success, ) = address(this).call(_data);
            require(success, "Emergency action failed");
        }
        
        emergencyMode = false;
    }
    
    function getTransaction(uint256 _id) 
        public 
        view 
        override 
        returns (Transaction memory) 
    {
        return transactions[_id];
    }
    
    function getRequiredConfirmations() 
        public 
        view 
        override 
        returns (uint256) 
    {
        return requiredConfirmations;
    }
    
    function isOwner(address _owner) 
        public 
        view 
        override 
        returns (bool) 
    {
        return isOwner[_owner];
    }
}
