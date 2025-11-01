// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title ISettlement
 * @dev Interface for multi-chain settlement coordination
 */
interface ISettlement {
    enum SettlementStatus {
        INITIATED,
        IN_PROGRESS,
        VALIDATION,
        FINALIZED,
        FAILED
    }

    struct SettlementRequest {
        uint256 id;
        address from;
        address to;
        uint256 amount;
        uint256[] chainIds;
        bytes32[] transactionHashes;
        SettlementStatus status;
        uint256 timestamp;
        bytes metadata;
    }

    struct ChainSettlement {
        uint256 chainId;
        bytes32 transactionHash;
        uint256 amount;
        bool completed;
        uint256 timestamp;
    }

    struct ValidationResult {
        bool valid;
        string reason;
        uint256 confidence;
    }

    event SettlementInitiated(
        uint256 indexed id,
        address indexed from,
        uint256[] chainIds
    );

    event ChainSettlementCompleted(
        uint256 indexed settlementId,
        uint256 indexed chainId,
        bytes32 transactionHash
    );

    event SettlementFinalized(
        uint256 indexed id,
        address indexed to
    );

    event SettlementFailed(
        uint256 indexed id,
        string reason
    );

    function initiateSettlement(
        address _to,
        uint256 _amount,
        uint256[] memory _chainIds,
        bytes memory _metadata
    ) external returns (uint256);

    function reportChainSettlement(
        uint256 _settlementId,
        uint256 _chainId,
        bytes32 _transactionHash,
        uint256 _amount
    ) external;

    function validateSettlement(uint256 _settlementId) external returns (ValidationResult memory);

    function finalizeSettlement(uint256 _settlementId) external;

    function getSettlement(uint256 _id) external view returns (SettlementRequest memory);

    function getChainSettlements(uint256 _id) external view returns (ChainSettlement[] memory);
}
