// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "../interfaces/IBridge.sol";
import "./MultiSigBase.sol";
import "../oracles/Oracle.sol";

// Import LayerZero interfaces (mock for demonstration)
interface ILayerZeroEndpoint {
    struct lzTxObj {
        uint256 dstGasForCall;
        uint256 dstNativeAmount;
        bytes dstNativeAddr;
        bytes payload;
    }
    
    function send(uint16 _srcChainId, uint16 _dstChainId, uint64 _nonce, bytes calldata _payload, bytes calldata _lzParams) external;
    function estimateFees(uint16 _dstChainId, uint16 _srcChainId, uint bytes calldata _payload, bool _payInZRO, bytes calldata _adapterParams) external view returns (uint protocolFee, uint platformFee);
}

/**
 * @title LayerZeroBridge
 * @dev LayerZero-based bridge contract for cross-chain operations
 */
contract LayerZeroBridge is IBridge, MultiSigBase {
    using SafeMath for uint256;
    
    // LayerZero configuration
    mapping(uint256 => uint16) public chainIdMapping;
    mapping(uint16 => uint256) public reverseChainIdMapping;
    ILayerZeroEndpoint public layerZeroEndpoint;
    
    // Bridge state
    mapping(uint256 => BridgeRequest) public bridgeRequests;
    mapping(bytes32 => uint256) public processedMessages;
    uint256 public bridgeCount;
    uint256 public constant MIN_BRIDGE_AMOUNT = 1000; // 0.001 ETH
    uint256 public constant MAX_BRIDGE_AMOUNT = 1000000 * 1e18; // 1M tokens
    uint256 public constant BRIDGE_FEE_RATE = 100; // 1%
    
    uint256 public pausedChainId;
    bool public emergencyPaused;
    
    Oracle public oracleContract;
    
    event BridgeFeeUpdated(
        uint256 indexed newFeeRate,
        uint256 indexed oldFeeRate
    );
    
    event ChainPaused(
        uint256 indexed chainId,
        address indexed pauser
    );
    
    event ChainUnpaused(
        uint256 indexed chainId,
        address indexed unpauser
    );
    
    modifier chainNotPaused(uint256 _chainId) {
        require(pausedChainId != _chainId && !emergencyPaused, "Chain paused");
        _;
    }
    
    modifier validBridgeAmount(uint256 _amount) {
        require(_amount >= MIN_BRIDGE_AMOUNT, "Amount too small");
        require(_amount <= MAX_BRIDGE_AMOUNT, "Amount too large");
        _;
    }
    
    constructor(
        address[] memory _owners,
        uint256 _requiredConfirmations,
        uint256 _maxDelay,
        address _layerZeroEndpoint,
        address _oracle
    ) MultiSigBase(_owners, _requiredConfirmations, _maxDelay) {
        layerZeroEndpoint = ILayerZeroEndpoint(_layerZeroEndpoint);
        oracleContract = Oracle(_oracle);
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
        validBridgeAmount(_amount)
        chainNotPaused(_chainId)
    {
        require(_to != address(0), "Invalid recipient");
        require(_to != msg.sender, "Cannot bridge to self");
        require(oracleContract.isOracleHealthy(keccak256(abi.encodePacked("bridge", _chainId))), 
                "Oracle unhealthy");
        
        uint256 id = bridgeCount++;
        
        uint256 bridgeFee = calculateBridgeFee(_amount);
        uint256 netAmount = _amount.sub(bridgeFee);
        
        bridgeRequests[id] = BridgeRequest({
            id: id,
            from: msg.sender,
            to: _to,
            amount: netAmount,
            chainId: _chainId,
            hashLock: _hashLock,
            transactionHash: bytes32(0),
            timestamp: block.timestamp,
            status: BridgeStatus.PENDING,
            payload: _payload
        });
        
        // Emit event
        emit BridgeInitiated(id, msg.sender, _to, netAmount, _chainId);
        
        // Lock funds (this would be actual token transfer in production)
        // transferFrom(msg.sender, address(this), _amount);
        
        // Send cross-chain message via LayerZero
        sendCrossChainMessage(id, _chainId, _payload);
        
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
        
        // Verify signature (simplified)
        bytes32 messageHash = keccak256(abi.encodePacked(_id, request.to, request.amount));
        require(recoverSigner(messageHash, _signature) == request.from, "Invalid signature");
        
        request.status = BridgeStatus.COMPLETED;
        
        // Release funds
        // transfer(request.to, request.amount);
        
        emit BridgeCompleted(_id, request.to, request.amount, request.chainId);
    }
    
    function cancelBridge(uint256 _id) external override {
        BridgeRequest storage request = bridgeRequests[_id];
        
        require(request.status == BridgeStatus.PENDING, "Invalid status");
        require(msg.sender == request.from || isOwner[msg.sender], "Not authorized");
        
        // Check if bridge is too old (24 hours)
        require(block.timestamp <= request.timestamp + 86400, "Bridge too old");
        
        request.status = BridgeStatus.CANCELLED;
        
        // Return funds
        // transfer(request.from, request.amount);
        
        emit BridgeFailed(_id, "Cancelled");
    }
    
    function receiveCrossChainMessage(
        uint16 _srcChainId,
        bytes memory _payload
    ) external {
        require(msg.sender == address(layerZeroEndpoint), "Invalid sender");
        
        (uint256 id, bytes32 messageHash, bytes memory data) = abi.decode(_payload, (uint256, bytes32, bytes));
        
        // Check for replay protection
        require(processedMessages[messageHash] == 0, "Message already processed");
        
        processedMessages[messageHash] = id;
        
        // Process the message
        processCrossChainMessage(id, data);
        
        emit MessageReceived(_srcChainId, messageHash, data);
    }
    
    function processCrossChainMessage(uint256 _id, bytes memory _data) internal {
        BridgeRequest storage request = bridgeRequests[_id];
        
        if (request.status == BridgeStatus.PENDING) {
            // Mark as in progress
            request.status = BridgeStatus.IN_PROGRESS;
        } else if (request.status == BridgeStatus.IN_PROGRESS) {
            // Mark as completed
            request.status = BridgeStatus.COMPLETED;
            
            // Process completion logic
            // transfer(request.to, request.amount);
            
            emit BridgeCompleted(_id, request.to, request.amount, request.chainId);
        }
    }
    
    function sendCrossChainMessage(
        uint256 _id,
        uint256 _chainId,
        bytes memory _payload
    ) internal {
        require(chainIdMapping[_chainId] != 0, "Chain not supported");
        
        uint16 dstChainId = chainIdMapping[_chainId];
        bytes memory payload = abi.encode(_id, keccak256(_payload), _payload);
        
        layerZeroEndpoint.send(
            1, // srcChainId
            dstChainId,
            1, // nonce
            payload,
            abi.encodePacked(
                uint16(0x1000), // version
                uint256(150000), // dstGasForCall
                uint256(0), // dstNativeAmount
                "0x" // dstNativeAddr
            )
        );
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
    
    function calculateBridgeFee(uint256 _amount) public view returns (uint256) {
        return _amount.mul(BRIDGE_FEE_RATE).div(10000);
    }
    
    function addSupportedChain(uint256 _chainId, uint16 _layerZeroChainId) 
        external 
        onlyOwner 
    {
        chainIdMapping[_chainId] = _layerZeroChainId;
        reverseChainIdMapping[_layerZeroChainId] = _chainId;
    }
    
    function removeSupportedChain(uint256 _chainId) external onlyOwner {
        uint16 lzChainId = chainIdMapping[_chainId];
        delete chainIdMapping[_chainId];
        delete reverseChainIdMapping[lzChainId];
    }
    
    function pauseChain(uint256 _chainId) external onlyOwner {
        pausedChainId = _chainId;
        emit ChainPaused(_chainId, msg.sender);
    }
    
    function unpauseChain(uint256 _chainId) external onlyOwner {
        pausedChainId = 0;
        emit ChainUnpaused(_chainId, msg.sender);
    }
    
    function setEmergencyPaused(bool _paused) external onlyOwner {
        emergencyPaused = _paused;
    }
    
    function updateBridgeFee(uint256 _newFeeRate) 
        external 
        onlyOwner 
        checkDelay(_newFeeRate) 
    {
        emit BridgeFeeUpdated(_newFeeRate, BRIDGE_FEE_RATE);
        // Note: In production, this should be handled differently to avoid affecting existing bridges
    }
    
    function setMinMaxBridgeAmount(
        uint256 _minAmount,
        uint256 _maxAmount
    ) external onlyOwner {
        require(_minAmount < _maxAmount, "Invalid range");
        MIN_BRIDGE_AMOUNT = _minAmount;
        MAX_BRIDGE_AMOUNT = _maxAmount;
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
}
