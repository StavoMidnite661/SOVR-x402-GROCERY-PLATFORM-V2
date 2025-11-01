// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/security/PausableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/token/ERC20/extensions/ERC20PausableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/utils/math/SafeMathUpgradeable.sol";

/**
 * @title BaseSecurityContract
 * @dev Comprehensive security contract implementing all security patterns:
 * - Reentrancy guards using OpenZeppelin ReentrancyGuard
 * - Access control with role-based permissions
 * - Pausable mechanisms for emergency response
 * - Upgradeable patterns with proper governance
 */
abstract contract BaseSecurityContract is
    ReentrancyGuardUpgradeable,
    AccessControlUpgradeable,
    PausableUpgradeable,
    UUPSUpgradeable
{
    using SafeMathUpgradeable for uint256;

    // Role definitions for role-based access control
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant COMPLIANCE_ROLE = keccak256("COMPLIANCE_ROLE");
    bytes32 public constant ORACLE_ROLE = keccak256("ORACLE_ROLE");
    bytes32 public constant RELAYER_ROLE = keccak256("RELAYER_ROLE");
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    
    // Mapping to track authorized contracts that can call restricted functions
    mapping(address => bool) public authorizedContracts;
    
    // Security events for monitoring
    event AccessGranted(bytes32 role, address account, address indexed grantor);
    event AccessRevoked(bytes32 role, address account, address indexed revoker);
    event ContractAuthorized(address indexed contractAddress, bool authorized);
    event EmergencyPause(address indexed pauser, string reason);
    event EmergencyUnpause(address indexed unpauser, string reason);
    event SecurityCheck(address indexed caller, string checkType, bool result);

    // Custom errors for gas efficiency
    error UnauthorizedAccess(address account, bytes32 requiredRole);
    error ContractNotAuthorized(address contractAddress);
    error InvalidInitialization();
    error AlreadyInitialized();
    error EmergencyStop();
    error ZeroAddress();
    error ZeroValue();
    error InvalidRole(bytes32 role);

    // Modifiers for security patterns
    modifier onlyRole(bytes32 role) {
        if (!hasRole(role, msg.sender)) {
            revert UnauthorizedAccess(msg.sender, role);
        }
        _;
    }

    modifier onlyAdmin() {
        if (!hasRole(ADMIN_ROLE, msg.sender)) {
            revert UnauthorizedAccess(msg.sender, ADMIN_ROLE);
        }
        _;
    }

    modifier onlyAuthorizedContract() {
        if (!authorizedContracts[msg.sender]) {
            revert ContractNotAuthorized(msg.sender);
        }
        _;
    }

    modifier whenNotEmergencyStop() {
        if (paused()) {
            revert EmergencyStop();
        }
        _;
    }

    modifier validAddress(address _address) {
        if (_address == address(0)) {
            revert ZeroAddress();
        }
        _;
    }

    modifier validValue(uint256 _value) {
        if (_value == 0) {
            revert ZeroValue();
        }
        _;
    }

    modifier nonReentrant() {
        require(_status != _ENTERED, "ReentrancyGuard: reentrant call");
        _status = _LOCKED;
        _;
        _status = _UNLOCKED;
        return;
    }

    // Initialize function for upgradeable contracts
    function __BaseSecurityContract_init(
        address admin
    ) public virtual onlyInitializing validAddress(admin) {
        if (admin == address(0)) {
            revert ZeroAddress();
        }

        // Initialize parent contracts
        __ReentrancyGuard_init();
        __AccessControl_init();
        __Pausable_init();
        __UUPSUpgradeable_init();

        // Set up roles
        _setupRole(ADMIN_ROLE, admin);
        _setupRole(UPGRADER_ROLE, admin);
        _setRoleAdmin(ADMIN_ROLE, ADMIN_ROLE);
        _setRoleAdmin(COMPLIANCE_ROLE, ADMIN_ROLE);
        _setRoleAdmin(ORACLE_ROLE, ADMIN_ROLE);
        _setRoleAdmin(RELAYER_ROLE, ADMIN_ROLE);
        _setRoleAdmin(UPGRADER_ROLE, ADMIN_ROLE);

        emit AccessGranted(ADMIN_ROLE, admin, admin);
    }

    // Security management functions
    function grantRole(bytes32 role, address account) 
        public 
        override 
        onlyRole(getRoleAdmin(role)) 
        validAddress(account) 
    {
        require(role != bytes32(0), "Invalid role");
        _grantRole(role, account);
        emit AccessGranted(role, account, msg.sender);
    }

    function revokeRole(bytes32 role, address account) 
        public 
        override 
        onlyRole(getRoleAdmin(role)) 
        validAddress(account) 
    {
        require(role != bytes32(0), "Invalid role");
        _revokeRole(role, account);
        emit AccessRevoked(role, account, msg.sender);
    }

    function authorizeContract(address contractAddress, bool authorized) 
        external 
        onlyAdmin 
        validAddress(contractAddress) 
    {
        authorizedContracts[contractAddress] = authorized;
        emit ContractAuthorized(contractAddress, authorized);
    }

    // Emergency functions
    function emergencyPause(string calldata reason) 
        external 
        onlyAdmin 
    {
        _pause();
        emit EmergencyPause(msg.sender, reason);
    }

    function emergencyUnpause(string calldata reason) 
        external 
        onlyAdmin 
    {
        _unpause();
        emit EmergencyUnpause(msg.sender, reason);
    }

    // Security checks
    function performSecurityCheck(string calldata checkType) 
        external 
        returns (bool) 
    {
        // Implement various security checks based on type
        bool result;
        if (keccak256(bytes(checkType)) == keccak256(bytes("role_check"))) {
            result = hasRole(ADMIN_ROLE, msg.sender) || 
                    hasRole(COMPLIANCE_ROLE, msg.sender) || 
                    hasRole(ORACLE_ROLE, msg.sender);
        } else if (keccak256(bytes(checkType)) == keccak256(bytes("contract_check"))) {
            result = authorizedContracts[msg.sender] || 
                    hasRole(ADMIN_ROLE, msg.sender);
        } else {
            result = true;
        }

        emit SecurityCheck(msg.sender, checkType, result);
        return result;
    }

    // Upgrade authorization
    function _authorizeUpgrade(address newImplementation) 
        internal 
        override 
        onlyRole(UPGRADER_ROLE) 
    {
        // Additional upgrade authorization logic can be added here
        require(newImplementation != address(0), "Invalid implementation");
    }

    // Utility functions
    function hasAnyRole(address account, bytes32[] calldata roles) 
        external 
        view 
        returns (bool) 
    {
        for (uint256 i = 0; i < roles.length; i++) {
            if (hasRole(roles[i], account)) {
                return true;
            }
        }
        return false;
    }

    function getAllRoles(address account) 
        external 
        view 
        returns (bytes32[] memory) 
    {
        bytes32[] memory userRoles = new bytes32[](5);
        userRoles[0] = hasRole(ADMIN_ROLE, account) ? ADMIN_ROLE : bytes32(0);
        userRoles[1] = hasRole(COMPLIANCE_ROLE, account) ? COMPLIANCE_ROLE : bytes32(0);
        userRoles[2] = hasRole(ORACLE_ROLE, account) ? ORACLE_ROLE : bytes32(0);
        userRoles[3] = hasRole(RELAYER_ROLE, account) ? RELAYER_ROLE : bytes32(0);
        userRoles[4] = hasRole(UPGRADER_ROLE, account) ? UPGRADER_ROLE : bytes32(0);
        
        return userRoles;
    }
}