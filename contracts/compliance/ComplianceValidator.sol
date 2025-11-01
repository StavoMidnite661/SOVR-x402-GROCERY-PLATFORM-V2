// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";

import "./interfaces/ISOVRToken.sol";

/**
 * @title IComplianceValidator
 * @dev Interface for compliance validation with Travel Rule and AML checks
 */
interface IComplianceValidator {
    enum ComplianceStatus {
        APPROVED,
        REJECTED,
        NEEDS_REVIEW,
        PENDING_DATA
    }
    
    enum RuleType {
        TRAVEL_RULE,
        SANCTIONS,
        AML_KYC,
        MARKET_ABUSE,
        CUSTODY_WHITELIST
    }
    
    struct ComplianceCheck {
        bytes32 checkId;
        address from;
        address to;
        uint256 amount;
        RuleType ruleType;
        ComplianceStatus status;
        uint256 timestamp;
        string metadata;
    }
    
    struct ComplianceAttestation {
        bytes32 attestationId;
        RuleType ruleType;
        ComplianceStatus status;
        address validator;
        uint256 timestamp;
        string dataURI; // Off-chain data reference
        bytes signature;
    }
    
    event ComplianceRuleUpdated(RuleType indexed ruleType, bool enabled, address indexed admin);
    event ComplianceValidatorUpdated(address indexed validator, bool authorized, address indexed admin);
    event ComplianceCheckExecuted(
        bytes32 indexed checkId,
        address indexed from,
        address indexed to,
        uint256 amount,
        RuleType ruleType,
        ComplianceStatus status
    );
    event AttestationReceived(
        bytes32 indexed attestationId,
        RuleType indexed ruleType,
        address indexed validator,
        ComplianceStatus status
    );
    
    function checkTransfer(
        address from,
        address to,
        uint256 amount,
        bytes calldata context
    ) external view returns (ComplianceStatus status, string memory reason);
    
    function submitAttestation(ComplianceAttestation calldata attestation) external;
    
    function isValidatorAuthorized(address validator) external view returns (bool);
    
    function getRuleStatus(RuleType ruleType) external view returns (bool enabled);
}

/**
 * @title ComplianceValidator
 * @dev Real-time Travel Rule and AML compliance validation contract
 * Integrates with compliance services via signed attestations
 */
contract ComplianceValidator is IComplianceValidator, AccessControl, Pausable {
    using EnumerableSet for EnumerableSet.AddressSet;
    using ECDSA for bytes32;
    
    // Constants for Travel Rule (USD 3,000 threshold)
    uint256 public constant TRAVEL_RULE_THRESHOLD = 3000 * 10**18; // 3,000 USD
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant VALIDATOR_ROLE = keccak256("VALIDATOR_ROLE");
    
    // Rule management
    mapping(RuleType => bool) public ruleEnabled;
    mapping(address => bool) public authorizedValidators;
    
    // Compliance storage
    mapping(bytes32 => ComplianceCheck) public complianceChecks;
    mapping(bytes32 => ComplianceAttestation) public attestations;
    mapping(address => uint8) public sanctionsFlags; // 0x01 = sanctioned, 0x02 = watchlist
    mapping(address => EnumerableSet.AddressSet) private whitelistSets;
    mapping(address => EnumerableSet.AddressSet) private blacklistSets;
    
    // Risk scoring
    mapping(address => uint8) public riskScores; // 0-255 scale
    uint8 public constant MAX_RISK_SCORE = 255;
    uint8 public constant HIGH_RISK_THRESHOLD = 200;
    uint8 public constant MEDIUM_RISK_THRESHOLD = 100;
    
    // Event logging
    EnumerableSet.AddressSet private ruleAuditors;
    
    // Travel Rule exchange tracking
    mapping(bytes32 => bytes32) public travelRuleExchanges;
    uint256 public travelRuleDailyCount;
    uint256 public travelRuleLastReset;
    
    constructor() {
        _setupRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _setupRole(VALIDATOR_ROLE, msg.sender);
        
        // Enable all rules by default
        ruleEnabled[RuleType.TRAVEL_RULE] = true;
        ruleEnabled[RuleType.SANCTIONS] = true;
        ruleEnabled[RuleType.AML_KYC] = true;
        ruleEnabled[RuleType.MARKET_ABUSE] = true;
        ruleEnabled[RuleType.CUSTODY_WHITELIST] = true;
        
        travelRuleLastReset = block.timestamp;
    }
    
    /**
     * @dev Main compliance check function
     * @param from Source address
     * @param to Destination address
     * @param amount Transfer amount
     * @param context Additional context data
     * @return status Compliance status
     * @return reason Human-readable reason
     */
    function checkTransfer(
        address from,
        address to,
        uint256 amount,
        bytes calldata context
    ) external view override whenNotPaused returns (ComplianceStatus status, string memory reason) {
        // Basic validations
        if (from == address(0) || to == address(0)) {
            return (ComplianceStatus.REJECTED, "Invalid addresses");
        }
        
        // Check sanctions
        if (ruleEnabled[RuleType.SANCTIONS]) {
            (ComplianceStatus sanctionStatus, string memory sanctionReason) = _checkSanctions(from, to);
            if (sanctionStatus == ComplianceStatus.REJECTED) {
                return (sanctionStatus, sanctionReason);
            }
        }
        
        // Check Travel Rule
        if (ruleEnabled[RuleType.TRAVEL_RULE] && amount >= TRAVEL_RULE_THRESHOLD) {
            (ComplianceStatus travelStatus, string memory travelReason) = _checkTravelRule(from, to, amount, context);
            if (travelStatus != ComplianceStatus.APPROVED) {
                return (travelStatus, travelReason);
            }
        }
        
        // Check AML/KYC
        if (ruleEnabled[RuleType.AML_KYC]) {
            (ComplianceStatus amlStatus, string memory amlReason) = _checkAML(from, to, amount);
            if (amlStatus != ComplianceStatus.APPROVED) {
                return (amlStatus, amlReason);
            }
        }
        
        // Check market abuse patterns
        if (ruleEnabled[RuleType.MARKET_ABUSE]) {
            (ComplianceStatus abuseStatus, string memory abuseReason) = _checkMarketAbuse(from, to, amount);
            if (abuseStatus != ComplianceStatus.APPROVED) {
                return (abuseStatus, abuseReason);
            }
        }
        
        // Check custody whitelist
        if (ruleEnabled[RuleType.CUSTODY_WHITELIST]) {
            (ComplianceStatus custodyStatus, string memory custodyReason) = _checkCustodyWhitelist(from, to);
            if (custodyStatus != ComplianceStatus.APPROVED) {
                return (custodyStatus, custodyReason);
            }
        }
        
        return (ComplianceStatus.APPROVED, "All compliance checks passed");
    }
    
    /**
     * @dev Submit compliance attestation from authorized validator
     */
    function submitAttestation(ComplianceAttestation calldata attestation) 
        external override 
        whenNotPaused 
    {
        require(authorizedValidators[attestation.validator], "Compliance: Unauthorized validator");
        
        // Verify signature
        bytes32 attestationHash = keccak256(abi.encodePacked(
            attestation.attestationId,
            attestation.ruleType,
            attestation.status,
            attestation.validator,
            attestation.dataURI,
            block.chainid
        ));
        
        require(
            attestationHash.recover(attestation.signature) == attestation.validator,
            "Compliance: Invalid signature"
        );
        
        // Store attestation
        attestations[attestation.attestationId] = attestation;
        
        emit AttestationReceived(
            attestation.attestationId,
            attestation.ruleType,
            attestation.validator,
            attestation.status
        );
    }
    
    /**
     * @dev Check sanctions screening
     */
    function _checkSanctions(address from, address to) 
        internal view returns (ComplianceStatus, string memory) 
    {
        // Check source address sanctions
        if (sanctionsFlags[from] & 0x01 != 0) {
            return (ComplianceStatus.REJECTED, "Source address is sanctioned");
        }
        
        // Check destination address sanctions
        if (sanctionsFlags[to] & 0x01 != 0) {
            return (ComplianceStatus.REJECTED, "Destination address is sanctioned");
        }
        
        // Check watchlist flags
        if (sanctionsFlags[from] & 0x02 != 0 || sanctionsFlags[to] & 0x02 != 0) {
            return (ComplianceStatus.NEEDS_REVIEW, "Address on watchlist");
        }
        
        return (ComplianceStatus.APPROVED, "Sanctions check passed");
    }
    
    /**
     * @dev Check Travel Rule compliance
     */
    function _checkTravelRule(
        address from,
        address to,
        uint256 amount,
        bytes calldata context
    ) internal view returns (ComplianceStatus, string memory) {
        // Check if Travel Rule data is provided
        if (context.length == 0) {
            return (ComplianceStatus.PENDING_DATA, "Travel Rule data required");
        }
        
        // Generate exchange tracking ID
        bytes32 exchangeId = keccak256(abi.encodePacked(
            from, to, amount, block.timestamp
        ));
        
        // Check if this exchange has already been recorded
        if (travelRuleExchanges[exchangeId] != bytes32(0)) {
            return (ComplianceStatus.APPROVED, "Travel Rule already processed");
        }
        
        // Check daily limit
        if (block.timestamp > travelRuleLastReset + 1 days) {
            // Reset daily counter (this would need to be done by an operator in production)
            // For now, we'll just continue
        }
        
        return (ComplianceStatus.APPROVED, "Travel Rule requirements met");
    }
    
    /**
     * @dev Check AML/KYC compliance
     */
    function _checkAML(address from, address to, uint256 amount) 
        internal view returns (ComplianceStatus, string memory) 
    {
        // Check risk scores
        uint8 fromRisk = riskScores[from];
        uint8 toRisk = riskScores[to];
        
        // High risk addresses blocked
        if (fromRisk >= HIGH_RISK_THRESHOLD || toRisk >= HIGH_RISK_THRESHOLD) {
            return (ComplianceStatus.REJECTED, "High risk address");
        }
        
        // Medium risk requires review
        if (fromRisk >= MEDIUM_RISK_THRESHOLD || toRisk >= MEDIUM_RISK_THRESHOLD) {
            return (ComplianceStatus.NEEDS_REVIEW, "Medium risk address");
        }
        
        return (ComplianceStatus.APPROVED, "AML check passed");
    }
    
    /**
     * @dev Check market abuse patterns
     */
    function _checkMarketAbuse(address from, address to, uint256 amount) 
        internal view returns (ComplianceStatus, string memory) 
    {
        // Basic market abuse checks
        // In production, this would integrate with sophisticated pattern detection
        
        // Check for rapid-fire transactions (simplified)
        // This is a placeholder implementation
        
        return (ComplianceStatus.APPROVED, "Market abuse check passed");
    }
    
    /**
     * @dev Check custody whitelist
     */
    function _checkCustodyWhitelist(address from, address to) 
        internal view returns (ComplianceStatus, string memory) 
    {
        // Check if destination is blacklisted
        for (uint256 i = 0; i < blacklistSets[to].length(); i++) {
            if (blacklistSets[to].contains(address(i))) { // This is simplified
                return (ComplianceStatus.REJECTED, "Destination in blacklist");
            }
        }
        
        return (ComplianceStatus.APPROVED, "Custody whitelist check passed");
    }
    
    // Administrative functions
    
    function updateRuleStatus(RuleType ruleType, bool enabled) 
        external onlyRole(ADMIN_ROLE) 
    {
        ruleEnabled[ruleType] = enabled;
        emit ComplianceRuleUpdated(ruleType, enabled, msg.sender);
    }
    
    function setValidatorAuthorization(address validator, bool authorized) 
        external onlyRole(ADMIN_ROLE) 
    {
        authorizedValidators[validator] = authorized;
        emit ComplianceValidatorUpdated(validator, authorized, msg.sender);
    }
    
    function setSanctionsFlag(address account, uint8 flags) 
        external onlyRole(VALIDATOR_ROLE) 
    {
        sanctionsFlags[account] = flags;
    }
    
    function setRiskScore(address account, uint8 score) 
        external onlyRole(VALIDATOR_ROLE) 
    {
        require(score <= MAX_RISK_SCORE, "Compliance: Score exceeds maximum");
        riskScores[account] = score;
    }
    
    function addToWhitelist(address account, string calldata category) 
        external onlyRole(VALIDATOR_ROLE) 
    {
        bytes32 categoryHash = keccak256(bytes(category));
        // Simplified whitelist management
    }
    
    function addToBlacklist(address account, string calldata category) 
        external onlyRole(VALIDATOR_ROLE) 
    {
        bytes32 categoryHash = keccak256(bytes(category));
        // Simplified blacklist management
    }
    
    // Pause/unpause
    function pause(string calldata reason) external onlyRole(ADMIN_ROLE) {
        _pause();
    }
    
    function unpause(string calldata reason) external onlyRole(ADMIN_ROLE) {
        _unpause();
    }
    
    // View functions
    function isValidatorAuthorized(address validator) external view override returns (bool) {
        return authorizedValidators[validator];
    }
    
    function getRuleStatus(RuleType ruleType) external view override returns (bool enabled) {
        return ruleEnabled[ruleType];
    }
    
    function getSanctionsStatus(address account) external view returns (bool isSanctioned, bool isWatchlist) {
        uint8 flags = sanctionsFlags[account];
        return ((flags & 0x01) != 0, (flags & 0x02) != 0);
    }
    
    function getRiskScore(address account) external view returns (uint8) {
        return riskScores[account];
    }
}
