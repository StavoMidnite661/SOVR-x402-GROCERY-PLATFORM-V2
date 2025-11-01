// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title IMultiSig
 * @dev Interface for multi-signature governance controls
 */
interface IMultiSig {
    enum TransactionStatus {
        PENDING,
        CONFIRMED,
        EXECUTED,
        CANCELLED
    }

    struct Transaction {
        uint256 id;
        address target;
        uint256 value;
        bytes data;
        string description;
        uint256 confirmations;
        uint256 timestamp;
        TransactionStatus status;
        address[] confirmers;
    }

    struct Proposal {
        uint256 id;
        string proposalType;
        bytes32 proposalHash;
        uint256 confirmations;
        uint256 deadline;
        TransactionStatus status;
        address proposer;
        string metadata;
    }

    event TransactionProposed(
        uint256 indexed id,
        address indexed proposer,
        string description
    );

    event TransactionConfirmed(
        uint256 indexed id,
        address indexed confirmer
    );

    event TransactionExecuted(
        uint256 indexed id,
        address indexed executor
    );

    event TransactionCancelled(
        uint256 indexed id,
        address indexed canceller
    );

    event EmergencyActionTriggered(
        string indexed actionType,
        address indexed trigger,
        string reason
    );

    function proposeTransaction(
        address _target,
        uint256 _value,
        bytes memory _data,
        string memory _description
    ) external returns (uint256);

    function confirmTransaction(uint256 _id) external;

    function executeTransaction(uint256 _id) external;

    function cancelTransaction(uint256 _id) external;

    function getTransaction(uint256 _id) external view returns (Transaction memory);

    function getRequiredConfirmations() external view returns (uint256);

    function isOwner(address _owner) external view returns (bool);

    function triggerEmergencyAction(
        string memory _actionType,
        string memory _reason,
        bytes memory _data
    ) external;
}
