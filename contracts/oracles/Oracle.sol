// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "../interfaces/IOracle.sol";
import "./MultiSigBase.sol";

/**
 * @title Oracle
 * @dev Oracle integration with Chainlink, Tellor, and circuit breaker mechanisms
 */
contract Oracle is IOracle, MultiSigBase {
    using SafeMath for uint256;
    
    struct OracleConfig {
        bool enabled;
        uint256 maxDeviation;
        uint256 heartbeat;
        address priceFeed;
        address tellorOracle;
    }
    
    mapping(bytes32 => OracleData) public oracleData;
    mapping(bytes32 => OracleConfig) public oracleConfigs;
    mapping(bytes32 => uint256) public lastUpdate;
    mapping(bytes32 => uint256) public circuitBreakerTriggered;
    mapping(OracleType => mapping(bytes32 => bool)) public isHealthy;
    
    uint256 public constant PRICE_PRECISION = 1e8;
    uint256 public constant MAX_CIRCUIT_BREAKER_TRIGGERS = 3;
    uint256 public circuitBreakerCooldown = 3600; // 1 hour
    
    event OracleHealthCheck(
        bytes32 indexed queryId,
        OracleType indexed oracleType,
        bool healthy
    );
    
    modifier validOracleType(OracleType _type) {
        require(_type <= OracleType.COMPOSITE, "Invalid oracle type");
        _;
    }
    
    modifier oracleAuthorized(bytes32 _queryId) {
        require(isOwner[msg.sender] || msg.sender == oracleConfigs[_queryId].priceFeed || 
                msg.sender == oracleConfigs[_queryId].tellorOracle, "Not authorized");
        _;
    }
    
    constructor(
        address[] memory _owners,
        uint256 _requiredConfirmations,
        uint256 _maxDelay
    ) MultiSigBase(_owners, _requiredConfirmations, _maxDelay) {}
    
    function configureOracle(
        bytes32 _queryId,
        OracleType _type,
        address _priceFeed,
        address _tellorOracle,
        uint256 _maxDeviation,
        uint256 _heartbeat
    ) external onlyOwner {
        oracleConfigs[_queryId] = OracleConfig({
            enabled: true,
            maxDeviation: _maxDeviation,
            heartbeat: _heartbeat,
            priceFeed: _priceFeed,
            tellorOracle: _tellorOracle
        });
        
        isHealthy[_type][_queryId] = true;
    }
    
    function updateOracleData(
        bytes32 _queryId,
        OracleData memory _data
    ) external override oracleAuthorized(_queryId) {
        require(oracleConfigs[_queryId].enabled, "Oracle not configured");
        require(block.timestamp >= lastUpdate[_queryId] + oracleConfigs[_queryId].heartbeat, 
                "Heartbeat not met");
        
        OracleType oracleType = _data.oracleType;
        require(oracleType <= OracleType.COMPOSITE, "Invalid oracle type");
        
        // Validate data
        require(_data.timestamp <= block.timestamp, "Future timestamp");
        require(_data.value > 0, "Invalid value");
        
        // Check deviation if we have existing data
        if (oracleData[_queryId].value > 0) {
            uint256 deviation = calculateDeviation(_data.value, oracleData[_queryId].value);
            require(deviation <= oracleConfigs[_queryId].maxDeviation, 
                   "Deviation too high");
        }
        
        // Update circuit breaker tracking
        if (isHealthy[oracleType][_queryId]) {
            lastUpdate[_queryId] = block.timestamp;
            oracleData[_queryId] = _data;
            isHealthy[oracleType][_queryId] = true;
        } else {
            // If unhealthy, require consensus from multiple sources
            require(_data.timestamp >= circuitBreakerTriggered[_queryId] + circuitBreakerCooldown,
                   "Circuit breaker cooldown");
            oracleData[_queryId] = _data;
            isHealthy[oracleType][_queryId] = true;
            circuitBreakerTriggered[_queryId] = 0;
        }
        
        emit OracleDataUpdated(_queryId, _data);
    }
    
    function triggerCircuitBreaker(
        OracleType _oracleType,
        bytes32 _queryId,
        string memory _reason
    ) external override oracleAuthorized(_queryId) validOracleType(_oracleType) {
        require(isHealthy[_oracleType][_queryId], "Already unhealthy");
        
        circuitBreakerTriggered[_queryId] = block.timestamp;
        isHealthy[_oracleType][_queryId] = false;
        
        emit CircuitBreakerTriggered(_oracleType, _queryId, _reason);
        emit OracleHealthCheck(_queryId, _oracleType, false);
    }
    
    function getPriceData(bytes32 _queryId) 
        external 
        view 
        override 
        returns (PriceData memory) 
    {
        OracleData memory data = oracleData[_queryId];
        
        return PriceData({
            price: data.value,
            lastUpdated: data.timestamp,
            confidence: 100, // Base confidence, can be calculated
            decimals: 8,
            dataSource: bytes32(uint256(_queryId) << 32 | uint256(data.oracleType))
        });
    }
    
    function getComplianceData(bytes32 _queryId) 
        external 
        view 
        override 
        returns (ComplianceData memory) 
    {
        // For now, return mock compliance data
        // In production, this would interface with actual compliance data
        return ComplianceData({
            documentHash: _queryId,
            timestamp: block.timestamp,
            documentType: "KYC",
            verified: true,
            verifier: address(this)
        });
    }
    
    function isOracleHealthy(bytes32 _queryId) 
        external 
        view 
        override 
        returns (bool) 
    {
        return isHealthy[OracleType.CHAINLINK][_queryId] || 
               isHealthy[OracleType.TELLOR][_queryId];
    }
    
    function getLatestData(bytes32 _queryId) 
        external 
        view 
        override 
        returns (OracleData memory) 
    {
        return oracleData[_queryId];
    }
    
    function checkOracleHealth(bytes32 _queryId) public returns (bool) {
        OracleType oracleType = oracleData[_queryId].oracleType;
        bool healthy = isHealthy[oracleType][_queryId];
        
        // Check heartbeat
        if (healthy && block.timestamp >= lastUpdate[_queryId] + oracleConfigs[_queryId].heartbeat) {
            healthy = false;
            isHealthy[oracleType][_queryId] = false;
            emit OracleHealthCheck(_queryId, oracleType, false);
        }
        
        return healthy;
    }
    
    function calculateDeviation(uint256 _newValue, uint256 _oldValue) 
        internal 
        pure 
        returns (uint256) 
    {
        if (_newValue >= _oldValue) {
            return ((_newValue - _oldValue) * PRICE_PRECISION) / _oldValue;
        } else {
            return ((_oldValue - _newValue) * PRICE_PRECISION) / _oldValue;
        }
    }
    
    function updateCircuitBreakerCooldown(uint256 _newCooldown) 
        external 
        onlyOwner 
        checkDelay(_newCooldown) 
    {
        circuitBreakerCooldown = _newCooldown;
    }
    
    function batchUpdateOracleData(
        bytes32[] memory _queryIds,
        OracleData[] memory _data
    ) external oracleAuthorized(_queryIds[0]) {
        require(_queryIds.length == _data.length, "Array length mismatch");
        
        for (uint256 i = 0; i < _queryIds.length; i++) {
            updateOracleData(_queryIds[i], _data[i]);
        }
    }
}

// SafeMath library for overflow protection
library SafeMath {
    function add(uint256 a, uint256 b) internal pure returns (uint256) {
        uint256 c = a + b;
        require(c >= a, "SafeMath: addition overflow");
        return c;
    }
    
    function sub(uint256 a, uint256 b) internal pure returns (uint256) {
        require(b <= a, "SafeMath: subtraction overflow");
        return a - b;
    }
    
    function mul(uint256 a, uint256 b) internal pure returns (uint256) {
        if (a == 0) return 0;
        uint256 c = a * b;
        require(c / a == b, "SafeMath: multiplication overflow");
        return c;
    }
    
    function div(uint256 a, uint256 b) internal pure returns (uint256) {
        require(b > 0, "SafeMath: division by zero");
        return a / b;
    }
}
