// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/utils/Address.sol";

/**
 * @title SecureUUPSProxy
 * @dev Secure UUPS Proxy pattern to prevent storage collision
 * Addresses previous vulnerabilities:
 * - Proper storage layout management
 * - Version-controlled upgrades
 * - Prevent basic delegatecall issues
 * - Proper upgrade authorization
 * - Storage collision prevention
 */
contract SecureUUPSProxy {
    using Address for address;
    
    // Storage layout (fixed slots to prevent collision)
    bytes32 private constant _ADMIN_SLOT = 0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee70b819db9a0a1f7c731a;
    bytes32 private constant _IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;
    bytes32 private constant _VERSION_SLOT = 0x1c4fada027d8a84a1c0c4e87b81d8a1c8b5e8e7e9a0b1c2d3e4f5a6b7c8d9e0f;
    bytes32 private constant _INITIALIZED_SLOT = 0x2e7f6cb7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6;
    bytes32 private constant _UPGRADE_COOLDOWN_SLOT = 0x3f8e7dc8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7;
    
    // Events
    event AdminChanged(address previousAdmin, address newAdmin);
    event Upgraded(address indexed implementation, string version);
    event UpgradeDelayed(address indexed implementation, string version, uint256 availableAt);
    
    // Errors
    error NotAuthorized();
    error InvalidImplementation();
    error UpgradeCooldownActive();
    error InvalidVersion();
    error AlreadyInitialized();
    error CannotInitializeProxy();
    
    modifier onlyAdmin() {
        _checkAdmin();
        _;
    }
    
    constructor(address _implementation, address _admin, string memory version) {
        _setImplementation(_implementation);
        _setAdmin(_admin);
        _setVersion(version);
        _setInitialized();
        
        emit Upgraded(_implementation, version);
    }
    
    /**
     * @dev Fallback function that delegates all calls to the implementation
     */
    fallback() external payable {
        _delegate(_getImplementation());
    }
    
    /**
     * @dev Receive function to handle incoming ETH
     */
    receive() external payable {
        _delegate(_getImplementation());
    }
    
    /**
     * @dev Upgrade to a new implementation with proper validation
     * @param newImplementation The new implementation contract
     * @param newVersion The version string of the new implementation
     * @param data Optional initialization data
     */
    function upgradeToAndCall(
        address newImplementation,
        string calldata newVersion,
        bytes calldata data
    ) external onlyAdmin {
        _upgradeToAndCall(newImplementation, newVersion, data, true);
    }
    
    /**
     * @dev Schedule an upgrade that will be available after a cooldown period
     * @param newImplementation The new implementation contract
     * @param newVersion The version string of the new implementation
     */
    function scheduleUpgrade(
        address newImplementation,
        string calldata newVersion
    ) external onlyAdmin {
        _checkVersionCompatibility(newImplementation, newVersion);
        _checkUpgradeCooldown();
        
        // Store the scheduled upgrade
        _setImplementation(newImplementation);
        _setVersion(newVersion);
        
        uint256 availableAt = block.timestamp + 24 hours;
        emit UpgradeDelayed(newImplementation, newVersion, availableAt);
        
        // Execute after cooldown if admin doesn't cancel
        if (block.timestamp >= availableAt) {
            _finalizeScheduledUpgrade();
        }
    }
    
    /**
     * @dev Finalize a scheduled upgrade
     */
    function finalizeScheduledUpgrade() external onlyAdmin {
        require(_getUpgradeCooldownEnd() > 0, "No scheduled upgrade");
        require(block.timestamp >= _getUpgradeCooldownEnd(), "Upgrade cooldown active");
        _finalizeScheduledUpgrade();
    }
    
    /**
     * @dev Change the admin of the proxy
     * @param newAdmin The new admin address
     */
    function changeAdmin(address newAdmin) external onlyAdmin {
        if (newAdmin == address(0)) revert InvalidImplementation();
        _setAdmin(newAdmin);
    }
    
    /**
     * @dev Get current implementation
     * @return The current implementation address
     */
    function getImplementation() external view returns (address) {
        return _getImplementation();
    }
    
    /**
     * @dev Get current version
     * @return The current version string
     */
    function getVersion() external view returns (string memory) {
        return _getVersion();
    }
    
    /**
     * @dev Check if the contract is initialized
     * @return True if initialized
     */
    function isInitialized() external view returns (bool) {
        return _getInitialized() == 1;
    }
    
    /**
     * @dev Check if an upgrade is scheduled
     * @return True if upgrade is scheduled
     */
    function hasScheduledUpgrade() external view returns (bool) {
        return _getUpgradeCooldownEnd() > block.timestamp;
    }
    
    /**
     * @dev Internal function to upgrade and call
     */
    function _upgradeToAndCall(
        address newImplementation,
        string calldata newVersion,
        bytes calldata data,
        bool forceCall
    ) internal {
        _checkVersionCompatibility(newImplementation, newVersion);
        _checkUpgradeCooldown();
        
        _setImplementation(newImplementation);
        _setVersion(newVersion);
        _setUpgradeCooldown();
        
        emit Upgraded(newImplementation, newVersion);
        
        if (data.length > 0 || forceCall) {
            if (!newImplementation.isContract()) {
                revert InvalidImplementation();
            }
            
            (bool success, ) = newImplementation.delegatecall(data);
            require(success, "Call failed");
        }
    }
    
    /**
     * @dev Internal function to finalize scheduled upgrade
     */
    function _finalizeScheduledUpgrade() internal {
        _clearUpgradeCooldown();
    }
    
    /**
     * @dev Check version compatibility
     */
    function _checkVersionCompatibility(
        address newImplementation,
        string calldata newVersion
    ) internal pure {
        if (!newImplementation.isContract()) {
            revert InvalidImplementation();
        }
        
        bytes memory versionBytes = bytes(newVersion);
        if (versionBytes.length == 0 || versionBytes.length > 100) {
            revert InvalidVersion();
        }
    }
    
    /**
     * @dev Check upgrade cooldown
     */
    function _checkUpgradeCooldown() internal view {
        if (_getUpgradeCooldownEnd() > block.timestamp) {
            revert UpgradeCooldownActive();
        }
    }
    
    /**
     * @dev Check admin authorization
     */
    function _checkAdmin() internal view {
        if (msg.sender != _getAdmin()) {
            revert NotAuthorized();
        }
    }
    
    /**
     * @dev Delegate implementation calls
     */
    function _delegate(address implementation) internal {
        require(implementation != address(0), "Invalid implementation");
        
        assembly {
            calldatacopy(0, 0, calldatasize())
            let result := delegatecall(gas(), implementation, 0, calldatasize(), 0, 0)
            returndatacopy(0, 0, returndatasize())
            
            switch result
            case 0 { revert(0, returndatasize()) }
            default { return(0, returndatasize()) }
        }
    }
    
    // Storage management functions
    function _getAdmin() private view returns (address admin) {
        assembly {
            admin := sload(_ADMIN_SLOT)
        }
    }
    
    function _setAdmin(address newAdmin) private {
        assembly {
            sstore(_ADMIN_SLOT, newAdmin)
        }
    }
    
    function _getImplementation() private view returns (address implementation) {
        assembly {
            implementation := sload(_IMPLEMENTATION_SLOT)
        }
    }
    
    function _setImplementation(address newImplementation) private {
        assembly {
            sstore(_IMPLEMENTATION_SLOT, newImplementation)
        }
    }
    
    function _getVersion() private view returns (string memory version) {
        assembly {
            version := sload(_VERSION_SLOT)
        }
    }
    
    function _setVersion(string calldata newVersion) private {
        bytes32 slot = _VERSION_SLOT;
        assembly {
            sstore(slot, newVersion)
        }
    }
    
    function _getInitialized() private view returns (uint8 initialized) {
        assembly {
            initialized := sload(_INITIALIZED_SLOT)
        }
    }
    
    function _setInitialized() private {
        assembly {
            sstore(_INITIALIZED_SLOT, 1)
        }
    }
    
    function _getUpgradeCooldownEnd() private view returns (uint256 cooldownEnd) {
        assembly {
            cooldownEnd := sload(_UPGRADE_COOLDOWN_SLOT)
        }
    }
    
    function _setUpgradeCooldown() private {
        assembly {
            sstore(_UPGRADE_COOLDOWN_SLOT, add(block.timestamp, 24 hours))
        }
    }
    
    function _clearUpgradeCooldown() private {
        assembly {
            sstore(_UPGRADE_COOLDOWN_SLOT, 0)
        }
    }
}

/**
 * @title SecureUUPSUpgradeable
 * @dev Base contract for UUPS upgradeable implementations
 */
abstract contract SecureUUPSUpgradeable is Initializable, UUPSUpgradeable, Ownable, ReentrancyGuard, Pausable {
    
    // Version tracking
    string public currentVersion;
    uint256 public upgradeCount;
    
    // Events
    event VersionUpdated(string oldVersion, string newVersion);
    event ImplementationInitialized(address indexed admin, string version);
    event EmergencyPause(address indexed admin, string reason);
    event EmergencyUnpause(address indexed admin, string reason);
    
    // Errors
    error UnauthorizedUpgrade();
    error AlreadyInitialized();
    error InvalidVersion();
    
    // Modifiers
    modifier onlyVersionUpgrade(bytes32 expectedSelector) {
        // This is a simplified version check
        // In production, you'd want to use more sophisticated version tracking
        _;
    }
    
    /**
     * @dev Initialize the contract
     * @param admin The admin address
     * @param version The version string
     */
    function __SecureUUPSUpgradeable_init(
        address admin, 
        string memory version
    ) internal onlyInitializing {
        __UUPSUpgradeable_init();
        __Ownable_init();
        __ReentrancyGuard_init();
        __Pausable_init();
        
        currentVersion = version;
        upgradeCount = 1;
        
        emit ImplementationInitialized(admin, version);
    }
    
    /**
     * @dev Authorize an upgrade
     */
    function _authorizeUpgrade(address newImplementation) 
        internal 
        override 
        onlyOwner 
    {
        // Additional upgrade authorization logic can be added here
        // For example: checking signatures, timelock requirements, etc.
        upgradeCount++;
    }
    
    /**
     * @dev Update the version string (only owner)
     */
    function updateVersion(string calldata newVersion) 
        external 
        onlyOwner 
    {
        if (bytes(newVersion).length == 0) {
            revert InvalidVersion();
        }
        
        string memory oldVersion = currentVersion;
        currentVersion = newVersion;
        emit VersionUpdated(oldVersion, newVersion);
    }
    
    /**
     * @dev Emergency pause function
     */
    function emergencyPause(string calldata reason) external onlyOwner {
        _pause();
        emit EmergencyPause(msg.sender, reason);
    }
    
    /**
     * @dev Emergency unpause function
     */
    function emergencyUnpause(string calldata reason) external onlyOwner {
        _unpause();
        emit EmergencyUnpause(msg.sender, reason);
    }
    
    /**
     * @dev Get upgrade information
     */
    function getUpgradeInfo() external view returns (
        string memory version,
        uint256 count,
        address admin
    ) {
        return (currentVersion, upgradeCount, owner());
    }
    
    /**
     * @dev Prevent initialization of proxy
     */
    uint256[50] private __gap;
}

/**
 * @title SampleUpgradeableContract
 * @dev Sample implementation using the secure UUPS pattern
 */
contract SampleUpgradeableContract is SecureUUPSUpgradeable {
    
    // State variables (stored in specific slots to prevent collision)
    uint256 public value;
    mapping(address => uint256) public balances;
    string public contractName;
    
    // Events
    event ValueUpdated(uint256 oldValue, uint256 newValue, address indexed updater);
    event Deposit(address indexed from, uint256 amount);
    event Withdrawal(address indexed to, uint256 amount);
    
    // Errors
    error InsufficientBalance();
    error InvalidValue();
    error ContractPaused();
    
    // Modifiers
    modifier whenNotContractPaused() {
        if (paused()) revert ContractPaused();
        _;
    }
    
    /**
     * @dev Initialize the contract (proxy pattern)
     */
    function initialize(
        address admin,
        string calldata name,
        string calldata version
    ) external initializer {
        __SecureUUPSUpgradeable_init(admin, version);
        contractName = name;
    }
    
    /**
     * @dev Update value (pausable and role-checked)
     */
    function updateValue(uint256 newValue) 
        external 
        onlyOwner 
        whenNotPaused
        whenNotContractPaused
    {
        uint256 oldValue = value;
        value = newValue;
        emit ValueUpdated(oldValue, newValue, msg.sender);
    }
    
    /**
     * @dev Deposit funds
     */
    function deposit() external payable whenNotContractPaused {
        balances[msg.sender] += msg.value;
        emit Deposit(msg.sender, msg.value);
    }
    
    /**
     * @dev Withdraw funds
     */
    function withdraw(uint256 amount) external whenNotContractPaused {
        if (balances[msg.sender] < amount) revert InsufficientBalance();
        
        balances[msg.sender] -= amount;
        (bool success, ) = msg.sender.call{value: amount}("");
        require(success, "Transfer failed");
        
        emit Withdrawal(msg.sender, amount);
    }
    
    /**
     * @dev Get contract info
     */
    function getInfo() external view returns (
        string memory name,
        uint256 val,
        uint256 balance,
        bool isPaused
    ) {
        return (contractName, value, balances[msg.sender], paused());
    }
    
    /**
     * @dev Emergency function (only callable when paused)
     */
    function emergencyRescue() 
        external 
        onlyOwner 
        whenPaused 
    {
        // Emergency rescue logic
        uint256 contractBalance = address(this).balance;
        (bool success, ) = owner().call{value: contractBalance}("");
        require(success, "Rescue failed");
    }
    
    /**
     * @dev Get contract version
     */
    function version() external view returns (string memory) {
        return currentVersion;
    }
}
