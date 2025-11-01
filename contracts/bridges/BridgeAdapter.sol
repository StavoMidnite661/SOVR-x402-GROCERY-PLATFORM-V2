// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title BridgeAdapter
 * @dev Cross-chain bridge adapter for LayerZero, Wormhole, and Axelar integration
 */
contract BridgeAdapter {
    address public owner;
    mapping(uint256 => bool) public supportedChains;
    mapping(bytes32 => bool) public processedMessages;
    
    event BridgeInitiated(
        bytes32 indexed messageId,
        uint256 indexed sourceChain,
        uint256 indexed destinationChain,
        address token,
        uint256 amount,
        address sender
    );
    
    event BridgeCompleted(
        bytes32 indexed messageId,
        uint256 indexed destinationChain,
        address recipient,
        uint256 amount
    );
    
    event MessageReceived(
        bytes32 indexed messageId,
        uint256 indexed sourceChain,
        bytes payload
    );
    
    constructor() {
        owner = msg.sender;
    }
    
    modifier onlyOwner() {
        require(msg.sender == owner, "BridgeAdapter: Only owner");
        _;
    }
    
    function initiateBridge(
        address to,
        uint256 amount,
        uint256 destinationChain,
        bytes32 hashLock,
        bytes memory payload
    ) external returns (bytes32 messageId) {
        require(supportedChains[destinationChain], "BridgeAdapter: Unsupported chain");
        
        messageId = keccak256(abi.encodePacked(
            msg.sender,
            to,
            amount,
            destinationChain,
            hashLock,
            block.timestamp,
            block.number
        ));
        
        require(!processedMessages[messageId], "BridgeAdapter: Duplicate message");
        
        processedMessages[messageId] = true;
        
        emit BridgeInitiated(
            messageId,
            block.chainid,
            destinationChain,
            msg.sender,
            amount,
            msg.sender
        );
    }
    
    function completeBridge(
        uint256 id,
        bytes32 hashLock,
        bytes memory signature
    ) external {
        // Bridge completion logic would go here
    }
    
    function cancelBridge(uint256 id) external onlyOwner {
        // Bridge cancellation logic
    }
    
    function addSupportedChain(uint256 chainId) external onlyOwner {
        supportedChains[chainId] = true;
    }
    
    function removeSupportedChain(uint256 chainId) external onlyOwner {
        supportedChains[chainId] = false;
    }
    
    function isMessageProcessed(bytes32 messageId) external view returns (bool) {
        return processedMessages[messageId];
    }
}
