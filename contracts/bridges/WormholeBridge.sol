// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "../interfaces/IBridge.sol";
import "./MultiSigBase.sol";
import "../oracles/Oracle.sol";

// Wormhole core bridge interface
interface IWormhole {
    function publishMessage(uint32 nonce, bytes memory payload, uint8 consistencyLevel) external returns (uint32);
    function verifyMessage(uint32 hash) external view returns (bytes memory);
    function parseAndVerifyVM(bytes calldata encodedVM) external view returns (IWormhole.VM memory, bool);
}

/**
 * @title WormholeBridge
 * @dev Wormhole-based bridge contract for cross-chain operations
 */
contract WormholeBridge is IBridge, MultiSigBase {
    using SafeMath for uint256;
    
    // Wormhole configuration
    mapping(uint256 => uint16) public chainIdMapping;
    IWormhole public wormholeCore;
    
    // Bridge state
    mapping(uint256 => BridgeRequest) public bridgeRequests;
    mapping(uint32 => bool) public processedMessages;
    uint256 public bridgeCount;
    uint256 public constant RELAYER_REWARD = 10000000000000000; // 0.01 ETH
    uint256 public constant MESSAGE_FEE = 5000000000000000; // 0.005 ETH
    
    Oracle public oracleContract;
    uint256 public minChainId;
    uint256 public maxChainId;
    
    event WormholeMessagePublished(
        uint32 indexed nonce,
        uint256 indexed bridgeId,
        uint256 indexed chainId
    );
    
    event MessageDelivered(
        uint32 indexed nonce,
        address indexed recipient,
        uint256 amount
    );
    
    struct WormholeBridgeData {
        uint256 bridgeId;
        address from;
        address to;
        uint256 amount;
        uint256 chainId;
        bytes32 hashLock;
        bytes payload;
        uint256 timestamp;
    }
    
    constructor(
        address[] memory _owners,
        uint256 _requiredConfirmations,
        uint256 _maxDelay,
        address _wormholeCore,
        address _oracle,
        uint256 _minChainId,
        uint256 _maxChainId
    ) MultiSigBase(_owners, _requiredConfirmations, _maxDelay) {
        wormholeCore = IWormhole(_wormholeCore);
        oracleContract = Oracle(_oracle);
        minChainId = _minChainId;
        maxChainId = _maxChainId;
    }
    
    function initiateBridge(
        address _to,
        uint256 _amount,
        uint256 _chainId,
        bytes32 _hashLock,
        bytes memory _payload
    ) 
        external 
        override 
        returns (uint256) 
    {
        require(_to != address(0), "Invalid recipient");
        require(_to != msg.sender, "Cannot bridge to self");
        require(_chainId >= minChainId && _chainId <= maxChainId, "Chain not supported");
        require(_amount > RELAYER_REWARD.add(MESSAGE_FEE), "Amount too small");
        require(oracleContract.isOracleHealthy(keccak256(abi.encodePacked("wormhole", _chainId))), 
                "Oracle unhealthy");
        
        uint256 id = bridgeCount++;
        
        WormholeBridgeData memory bridgeData = WormholeBridgeData({
            bridgeId: id,
            from: msg.sender,
            to: _to,
            amount: _amount.sub(RELAYER_REWARD.add(MESSAGE_FEE)),
            chainId: _chainId,
            hashLock: _hashLock,
            payload: _payload,
            timestamp: block.timestamp
        });
        
        bridgeRequests[id] = BridgeRequest({
            id: id,
            from: msg.sender,
            to: _to,
            amount: bridgeData.amount,
            chainId: _chainId,
            hashLock: _hashLock,
            transactionHash: bytes32(0),
            timestamp: block.timestamp,
            status: BridgeStatus.PENDING,
            payload: abi.encode(bridgeData)
        });
        
        // Encode and publish message
        bytes memory messageData = abi.encode(bridgeData);
        uint32 nonce = wormholeCore.publishMessage(0, messageData, 200); // Finality level
        
        // Pay for message publishing (simplified - would be actual ETH transfer)
        // msg.value should include MESSAGE_FEE and RELAYER_REWARD
        
        emit BridgeInitiated(id, msg.sender, _to, bridgeData.amount, _chainId);
        emit WormholeMessagePublished(nonce, id, _chainId);
        
        return id;
    }
    
    function completeBridge(
        uint256 _id,
        bytes32 _hashLock,
        bytes memory _signature
    ) external override onlyOwner {
        BridgeRequest storage request = bridgeRequests[_id];
        
        require(request.status == BridgeStatus.PENDING, "Invalid status");
        require(request.hashLock == _hashLock, "Invalid hash lock");
        
        // Verify the message
        bytes memory payload = request.payload;
        WormholeBridgeData memory bridgeData = abi.decode(payload, (WormholeBridgeData));
        
        // Verify signature
        bytes32 messageHash = keccak256(payload);
        require(recoverSigner(messageHash, _signature) == bridgeData.from, "Invalid signature");
        
        request.status = BridgeStatus.COMPLETED;
        request.transactionHash = messageHash;
        
        // Process the completion
        processBridgeCompletion(_id, bridgeData);
        
        emit BridgeCompleted(_id, request.to, request.amount, request.chainId);
    }
    
    function cancelBridge(uint256 _id) external override {
        BridgeRequest storage request = bridgeRequests[_id];
        
        require(request.status == BridgeStatus.PENDING, "Invalid status");
        require(msg.sender == request.from || isOwner[msg.sender], "Not authorized");
        
        require(block.timestamp <= request.timestamp + 7200, "Bridge too old"); // 2 hours
        
        request.status = BridgeStatus.CANCELLED;
        
        emit BridgeFailed(_id, "Cancelled");
    }
    
    function deliverMessage(
        bytes memory encodedVm,
        address payable _relayer
    ) external onlyOwner {
        (IWormhole.VM memory vm, bool valid) = wormholeCore.parseAndVerifyVM(encodedVm);
        
        require(valid, "Invalid VM");
        require(!processedMessages[vm.nonce], "Already processed");
        
        processedMessages[vm.nonce] = true;
        
        // Decode the bridge data
        WormholeBridgeData memory bridgeData = abi.decode(vm.payload, (WormholeBridgeData));
        
        // Verify chain ID matches expected
        require(bridgeData.chainId == 1, "Wrong chain ID"); // Ethereum mainnet = 1
        
        // Find the bridge request
        BridgeRequest storage request = bridgeRequests[bridgeData.bridgeId];
        require(request.id == bridgeData.bridgeId, "Invalid bridge ID");
        
        // Update status to in progress
        request.status = BridgeStatus.IN_PROGRESS;
        
        // Pay relayer
        _relayer.transfer(RELAYER_REWARD);
        
        // Process bridge completion
        processBridgeCompletion(bridgeData.bridgeId, bridgeData);
        
        emit MessageDelivered(vm.nonce, bridgeData.to, bridgeData.amount);
    }
    
    function processBridgeCompletion(
        uint256 _id,
        WormholeBridgeData memory _bridgeData
    ) internal {
        BridgeRequest storage request = bridgeRequests[_id];
        
        if (request.status == BridgeStatus.IN_PROGRESS) {
            request.status = BridgeStatus.COMPLETED;
            request.transactionHash = keccak256(_bridgeData.payload);
            
            // Transfer tokens to recipient
            // transfer(_bridgeData.to, _bridgeData.amount);
        }
    }
    
    function getBridgeRequest(uint256 _id) 
        external 
        view 
        override 
        returns (BridgeRequest memory) 
    {
        return bridgeRequests[_id];
    }
    
    function getActiveBridgeIds() external view returns (uint256[] memory) {
        uint256[] memory activeIds = new uint256[](bridgeCount);
        uint256 count = 0;
        
        for (uint256 i = 0; i < bridgeCount; i++) {
            if (bridgeRequests[i].status == BridgeStatus.PENDING || 
                bridgeRequests[i].status == BridgeStatus.IN_PROGRESS) {
                activeIds[count] = i;
                count++;
            }
        }
        
        // Resize array
        uint256[] memory result = new uint256[](count);
        for (uint256 i = 0; i < count; i++) {
            result[i] = activeIds[i];
        }
        
        return result;
    }
    
    function addSupportedChain(uint256 _chainId, uint16 _wormholeChainId) 
        external 
        onlyOwner 
    {
        chainIdMapping[_chainId] = _wormholeChainId;
    }
    
    function removeSupportedChain(uint256 _chainId) external onlyOwner {
        delete chainIdMapping[_chainId];
    }
    
    function updateRelayerReward(uint256 _newReward) external onlyOwner {
        RELAYER_REWARD = _newReward;
    }
    
    function updateMessageFee(uint256 _newFee) external onlyOwner {
        MESSAGE_FEE = _newFee;
    }
    
    function setChainIdRange(
        uint256 _minChainId,
        uint256 _maxChainId
    ) external onlyOwner {
        require(_minChainId < _maxChainId, "Invalid range");
        minChainId = _minChainId;
        maxChainId = _maxChainId;
    }
    
    function isMessageProcessed(uint32 _nonce) external view returns (bool) {
        return processedMessages[_nonce];
    }
    
    function getBridgeFees() external view returns (uint256, uint256) {
        return (MESSAGE_FEE, RELAYER_REWARD);
    }
    
    function recoverSigner(bytes32 _messageHash, bytes memory _signature) 
        internal 
        pure 
        returns (address) 
    {
        bytes32 ethSignedMessageHash = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", _messageHash)
        );
        
        (bytes32 r, bytes32 s, uint8 v) = splitSignature(_signature);
        return ecrecover(ethSignedMessageHash, v, r, s);
    }
    
    function splitSignature(bytes memory _signature) 
        internal 
        pure 
        returns (bytes32 r, bytes32 s, uint8 v) 
    {
        require(_signature.length == 65, "Invalid signature length");
        
        assembly {
            r := mload(add(_signature, 32))
            s := mload(add(_signature, 64))
            v := byte(0, mload(add(_signature, 96)))
        }
    }
    
    // Fallback function to receive ETH
    receive() external payable {}
    
    // Emergency function to withdraw funds
    function emergencyWithdraw() external onlyOwner {
        payable(msg.sender).transfer(address(this).balance);
    }
}
