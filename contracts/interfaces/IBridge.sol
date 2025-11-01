// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title IBridge
 * @dev Interface for cross-chain bridge operations
 */
interface IBridge {
    enum BridgeStatus {
        PENDING,
        IN_PROGRESS,
        COMPLETED,
        FAILED,
        CANCELLED
    }

    struct BridgeRequest {
        uint256 id;
        address from;
        address to;
        uint256 amount;
        uint256 chainId;
        bytes32 hashLock;
        bytes32 transactionHash;
        uint256 timestamp;
        BridgeStatus status;
        bytes payload;
    }

    event BridgeInitiated(
        uint256 indexed id,
        address indexed from,
        address indexed to,
        uint256 amount,
        uint256 chainId
    );

    event BridgeCompleted(
        uint256 indexed id,
        address indexed to,
        uint256 amount,
        uint256 chainId
    );

    event BridgeFailed(
        uint256 indexed id,
        string reason
    );

    event MessageReceived(
        uint256 indexed chainId,
        bytes32 indexed messageHash,
        bytes payload
    );

    function initiateBridge(
        address _to,
        uint256 _amount,
        uint256 _chainId,
        bytes32 _hashLock,
        bytes memory _payload
    ) external returns (uint256);

    function completeBridge(
        uint256 _id,
        bytes32 _hashLock,
        bytes memory _signature
    ) external;

    function cancelBridge(uint256 _id) external;

    function getBridgeRequest(uint256 _id) external view returns (BridgeRequest memory);

    function getActiveBridgeIds() external view returns (uint256[] memory);
}
