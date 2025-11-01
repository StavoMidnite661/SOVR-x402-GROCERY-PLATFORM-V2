// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/**
 * @title IOracle
 * @dev Interface for oracle integration (Chainlink/Tellor)
 */
interface IOracle {
    enum OracleType {
        CHAINLINK,
        TELLOR,
        COMPOSITE
    }

    struct OracleData {
        uint256 value;
        uint256 timestamp;
        OracleType oracleType;
        bytes32 queryId;
        bool isValid;
    }

    struct PriceData {
        uint256 price;
        uint256 lastUpdated;
        uint256 confidence;
        uint256 decimals;
        bytes32 dataSource;
    }

    struct ComplianceData {
        bytes32 documentHash;
        uint256 timestamp;
        string documentType;
        bool verified;
        address verifier;
    }

    event OracleDataUpdated(
        bytes32 indexed queryId,
        OracleData data
    );

    event CircuitBreakerTriggered(
        OracleType indexed oracleType,
        bytes32 indexed queryId,
        string reason
    );

    function getPriceData(bytes32 _queryId) external view returns (PriceData memory);

    function getComplianceData(bytes32 _queryId) external view returns (ComplianceData memory);

    function updateOracleData(
        bytes32 _queryId,
        OracleData memory _data
    ) external;

    function isOracleHealthy(bytes32 _queryId) external view returns (bool);

    function triggerCircuitBreaker(
        OracleType _oracleType,
        bytes32 _queryId,
        string memory _reason
    ) external;

    function getLatestData(bytes32 _queryId) external view returns (OracleData memory);
}
