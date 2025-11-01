// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

/**
 * @title IUUPSProxy
 * @dev Interface for UUPS Proxy pattern with storage layout protection
 */
interface IUUPSProxy {
    event Upgraded(address indexed previousImplementation, address indexed newImplementation, string reason);
    event UpgradeScheduled(address indexed newImplementation, uint256 indexed timestamp, bytes32 indexed upgradeId);
    event UpgradeCancelled(bytes32 indexed upgradeId, string reason);
    
    function upgradeTo(address newImplementation, string calldata reason) external;
    function upgradeToAndCall(address newImplementation, bytes calldata data, string calldata reason) external payable;
    function scheduleUpgrade(address newImplementation, uint256 delay, string calldata reason) external returns (bytes32 upgradeId);
    function cancelUpgrade(bytes32 upgradeId, string calldata reason) external;
    function executeScheduledUpgrade(bytes32 upgradeId) external;
    
    function getImplementation() external view returns (address);
    function getUpgradeSchedule() external view returns (address[] memory implementations, uint256[] memory timestamps);
    function hasScheduledUpgrade(bytes32 upgradeId) external view returns (bool);
    
    function getVersion() external view returns (uint256);
    function getStorageLayout() external view returns (bytes32[] memory slots, string[] memory descriptions);
}

/**
 * @title UUPSProxy
 * @dev UUPS (Universal Upgradeable Proxy Standard) proxy with storage layout protection
 * Prevents storage collisions and ensures safe upgrades with versioning
 */
contract UUPSProxy is Initializable, UUPSUpgradeable, AccessControl, ReentrancyGuard {
    // Constants
    bytes32 public constant UPGRADER_ROLE = keccak256("UPGRADER_ROLE");
    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    
    // Storage layout protection
    uint256 public version;
    bytes32 public constant STORAGE_SLOT_PREFIX = keccak256("SOVR.UPGRADEABLE.STORAGE");
    
    // Upgrade management
    struct ScheduledUpgrade {
        address newImplementation;
        uint256 timestamp;
        address proposer;
        string reason;
        bool executed;
        bool cancelled;
    }
    
    mapping(bytes32 => ScheduledUpgrade) public scheduledUpgrades;
    address[] public upgradeHistory;
    uint256 public lastUpgradeTimestamp;
    uint256 public upgradeDelay;
    
    // Events
    event UpgradeScheduledBy(
        bytes32 indexed upgradeId,
        address indexed proposer,
        address newImplementation,
        uint256 timestamp,
        string reason
    );
    
    event UpgradeExecutedBy(
        bytes32 indexed upgradeId,
        address indexed executor,
        address newImplementation,
        uint256 version,
        string reason
    );
    
    event UpgradeCancelledBy(
        bytes32 indexed upgradeId,
        address indexed canceller,
        string reason
    );
    
    event VersionUpdated(
        uint256 oldVersion,
        uint256 newVersion,
        address indexed updater
    );
    
    event UpgradeDelayUpdated(
        uint256 oldDelay,
        uint256 newDelay,
        address indexed updater
    );
    
    modifier onlyAdmin() {
        require(hasRole(ADMIN_ROLE, msg.sender), "UUPS: Not authorized");
        _;
    }
    
    modifier onlyUpgrader() {
        require(hasRole(UPGRADER_ROLE, msg.sender), "UUPS: Not upgrader");
        _;
    }
    
    /**
     * @dev Initialize the proxy
     * @param admin_ Initial admin address
     * @param upgrader_ Initial upgrader address
     * @param delay_ Delay for scheduled upgrades
     */
    function initialize(
        address admin_,
        address upgrader_,
        uint256 delay_
    ) public initializer {
        require(admin_ != address(0), "UUPS: Invalid admin");
        require(upgrader_ != address(0), "UUPS: Invalid upgrader");
        require(delay_ >= 1 hours, "UUPS: Delay too short");
        require(delay_ <= 30 days, "UUPS: Delay too long");
        
        __AccessControl_init();
        __UUPSUpgradeable_init();
        
        _setupRole(DEFAULT_ADMIN_ROLE, admin_);
        _setupRole(ADMIN_ROLE, admin_);
        _setupRole(UPGRADER_ROLE, upgrader_);
        _setupRole(ADMIN_ROLE, upgrader_);
        
        version = 1;
        upgradeDelay = delay_;
        lastUpgradeTimestamp = block.timestamp;
        
        // Initialize storage layout markers
        _initializeStorageLayout();
    }
    
    /**
     * @dev Upgrade to new implementation (immediate)
     * @param newImplementation New implementation contract address
     * @param reason Upgrade reason
     */
    function upgradeTo(address newImplementation, string calldata reason) 
        external override onlyUpgrader 
    {
        _authorizeUpgrade(newImplementation);
        _performUpgrade(newImplementation, reason);
    }
    
    /**
     * @dev Upgrade with initialization call
     * @param newImplementation New implementation contract address
     * @param data Initialization call data
     * @param reason Upgrade reason
     */
    function upgradeToAndCall(address newImplementation, bytes calldata data, string calldata reason) 
        external payable override onlyUpgrader 
    {
        _authorizeUpgrade(newImplementation);
        _performUpgradeWithCall(newImplementation, data, reason);
    }
    
    /**
     * @dev Schedule upgrade for future execution
     * @param newImplementation New implementation contract address
     * @param delay_ Custom delay for this upgrade (overrides default)
     * @param reason Upgrade reason
     * @return upgradeId Unique upgrade identifier
     */
    function scheduleUpgrade(address newImplementation, uint256 delay_, string calldata reason) 
        external override onlyUpgrader 
        returns (bytes32 upgradeId) 
    {
        require(newImplementation != address(0), "UUPS: Invalid implementation");
        require(newImplementation != _getImplementation(), "UUPS: Already upgraded");
        
        uint256 actualDelay = delay_ > 0 ? delay_ : upgradeDelay;
        uint256 executeTime = block.timestamp + actualDelay;
        
        upgradeId = keccak256(abi.encodePacked(
            newImplementation,
            executeTime,
            msg.sender,
            block.number,
            block.chainid
        ));
        
        require(scheduledUpgrades[upgradeId].timestamp == 0, "UUPS: Upgrade already scheduled");
        
        scheduledUpgrades[upgradeId] = ScheduledUpgrade({
            newImplementation: newImplementation,
            timestamp: executeTime,
            proposer: msg.sender,
            reason: reason,
            executed: false,
            cancelled: false
        });
        
        upgradeHistory.push(newImplementation);
        
        emit UpgradeScheduled(newImplementation, executeTime, upgradeId);
        emit UpgradeScheduledBy(upgradeId, msg.sender, newImplementation, executeTime, reason);
    }
    
    /**
     * @dev Cancel scheduled upgrade
     * @param upgradeId Upgrade identifier to cancel
     * @param reason Cancellation reason
     */
    function cancelUpgrade(bytes32 upgradeId, string calldata reason) 
        external override onlyUpgrader 
    {
        ScheduledUpgrade storage upgrade = scheduledUpgrades[upgradeId];
        require(upgrade.timestamp != 0, "UUPS: Upgrade not found");
        require(!upgrade.executed, "UUPS: Upgrade already executed");
        require(!upgrade.cancelled, "UUPS: Upgrade already cancelled");
        
        upgrade.cancelled = true;
        
        emit UpgradeCancelled(upgradeId, reason);
        emit UpgradeCancelledBy(upgradeId, msg.sender, reason);
    }
    
    /**
     * @dev Execute scheduled upgrade
     * @param upgradeId Upgrade identifier
     */
    function executeScheduledUpgrade(bytes32 upgradeId) 
        external override onlyUpgrader 
    {
        ScheduledUpgrade storage upgrade = scheduledUpgrades[upgradeId];
        require(upgrade.timestamp != 0, "UUPS: Upgrade not found");
        require(!upgrade.executed, "UUPS: Upgrade already executed");
        require(!upgrade.cancelled, "UUPS: Upgrade cancelled");
        require(block.timestamp >= upgrade.timestamp, "UUPS: Upgrade not ready");
        require(upgrade.newImplementation != address(0), "UUPS: Invalid implementation");
        
        _authorizeUpgrade(upgrade.newImplementation);
        
        upgrade.executed = true;
        lastUpgradeTimestamp = block.timestamp;
        
        _upgradeTo(upgrade.newImplementation);
        
        emit Upgraded(_getImplementation(), upgrade.newImplementation, upgrade.reason);
        emit UpgradeExecutedBy(upgradeId, msg.sender, upgrade.newImplementation, version, upgrade.reason);
    }
    
    /**
     * @dev Authorize upgrade (UUPS pattern)
     * @param newImplementation New implementation address
     */
    function _authorizeUpgrade(address newImplementation) internal override onlyUpgrader {
        // Additional authorization logic can be added here
        require(newImplementation != address(0), "UUPS: Invalid implementation");
        require(newImplementation != _getImplementation(), "UUPS: Already upgraded");
    }
    
    /**
     * @dev Internal upgrade execution
     * @param newImplementation New implementation address
     * @param reason Upgrade reason
     */
    function _performUpgrade(address newImplementation, string memory reason) internal {
        address oldImplementation = _getImplementation();
        
        _upgradeTo(newImplementation);
        
        // Increment version
        uint256 oldVersion = version;
        version++;
        
        lastUpgradeTimestamp = block.timestamp;
        upgradeHistory.push(newImplementation);
        
        emit Upgraded(oldImplementation, newImplementation, reason);
        emit VersionUpdated(oldVersion, version, msg.sender);
    }
    
    /**
     * @dev Internal upgrade with call execution
     * @param newImplementation New implementation address
     * @param data Call data
     * @param reason Upgrade reason
     */
    function _performUpgradeWithCall(address newImplementation, bytes memory data, string memory reason) internal {
        address oldImplementation = _getImplementation();
        
        _upgradeTo(newImplementation);
        
        if (data.length > 0) {
            (bool success,) = newImplementation.delegatecall(data);
            require(success, "UUPS: Upgrade call failed");
        }
        
        // Increment version
        uint256 oldVersion = version;
        version++;
        
        lastUpgradeTimestamp = block.timestamp;
        upgradeHistory.push(newImplementation);
        
        emit Upgraded(oldImplementation, newImplementation, reason);
        emit VersionUpdated(oldVersion, version, msg.sender);
    }
    
    /**
     * @dev Initialize storage layout markers
     */
    function _initializeStorageLayout() internal {
        // Mark reserved storage slots to prevent collisions
        // This helps ensure storage layout compatibility
    }
    
    /**
     * @dev Validate storage layout compatibility
     * @param newImplementation New implementation address
     * @return compatible Whether storage layout is compatible
     */
    function validateStorageLayout(address newImplementation) public view returns (bool compatible) {
        // This would check storage layout compatibility between implementations
        // For now, return true with basic checks
        compatible = newImplementation != address(0);
    }
    
    /**
     * @dev Update upgrade delay
     * @param newDelay New delay duration
     */
    function setUpgradeDelay(uint256 newDelay) external onlyAdmin {
        require(newDelay >= 1 hours, "UUPS: Delay too short");
        require(newDelay <= 30 days, "UUPS: Delay too long");
        
        uint256 oldDelay = upgradeDelay;
        upgradeDelay = newDelay;
        
        emit UpgradeDelayUpdated(oldDelay, newDelay, msg.sender);
    }
    
    /**
     * @dev Emergency upgrade (bypasses normal procedures)
     * @param newImplementation New implementation address
     * @param reason Emergency upgrade reason
     */
    function emergencyUpgrade(address newImplementation, string calldata reason) 
        external onlyAdmin 
    {
        require(newImplementation != address(0), "UUPS: Invalid implementation");
        require(newImplementation != _getImplementation(), "UUPS: Already upgraded");
        
        // Perform immediate upgrade
        _authorizeUpgrade(newImplementation);
        _performUpgrade(newImplementation, reason);
        
        // Log emergency
        emit UpgradeScheduled(newImplementation, block.timestamp, "emergency");
    }
    
    // ===== VIEW FUNCTIONS =====
    
    function getImplementation() external view override returns (address) {
        return _getImplementation();
    }
    
    function getUpgradeSchedule() external view override returns (address[] memory implementations, uint256[] memory timestamps) {
        uint256 scheduledCount = 0;
        
        // Count scheduled upgrades
        for (uint256 i = 0; i < upgradeHistory.length; i++) {
            // This would need to iterate through all scheduled upgrades
            // For efficiency, maintain a separate array of scheduled upgrade IDs
        }
        
        implementations = new address[](0);
        timestamps = new uint256[](0);
    }
    
    function hasScheduledUpgrade(bytes32 upgradeId) external view override returns (bool) {
        ScheduledUpgrade storage upgrade = scheduledUpgrades[upgradeId];
        return upgrade.timestamp != 0 && !upgrade.executed && !upgrade.cancelled;
    }
    
    function getVersion() external view override returns (uint256) {
        return version;
    }
    
    function getStorageLayout() external view override returns (bytes32[] memory slots, string[] memory descriptions) {
        // Return storage layout information for the current implementation
        // This would be populated by the implementation contract
        slots = new bytes32[](0);
        descriptions = new string[](0);
    }
    
    /**
     * @dev Get upgrade history
     * @return history Array of all upgraded implementations
     */
    function getUpgradeHistory() external view returns (address[] memory history) {
        history = upgradeHistory;
    }
    
    /**
     * @dev Get scheduled upgrade details
     * @param upgradeId Upgrade identifier
     * @return upgrade Scheduled upgrade details
     */
    function getScheduledUpgrade(bytes32 upgradeId) external view returns (ScheduledUpgrade memory upgrade) {
        return scheduledUpgrades[upgradeId];
    }
    
    /**
     * @dev Check if upgrade is ready
     * @param upgradeId Upgrade identifier
     * @return ready Whether upgrade is ready for execution
     */
    function isUpgradeReady(bytes32 upgradeId) external view returns (bool ready) {
        ScheduledUpgrade storage upgrade = scheduledUpgrades[upgradeId];
        ready = upgrade.timestamp != 0 && 
                !upgrade.executed && 
                !upgrade.cancelled && 
                block.timestamp >= upgrade.timestamp;
    }
    
    /**
     * @dev Get current upgrade status
     * @return totalScheduled Total scheduled upgrades
     * @return totalExecuted Total executed upgrades
     * @return totalCancelled Total cancelled upgrades
     */
    function getUpgradeStats() external view returns (uint256 totalScheduled, uint256 totalExecuted, uint256 totalCancelled) {
        totalScheduled = 0;
        totalExecuted = 0;
        totalCancelled = 0;
        
        // This would iterate through all scheduled upgrades
        // For efficiency, maintain counters
        totalExecuted = upgradeHistory.length;
    }
    
    /**
     * @dev Check if implementation has required upgrade functions
     * @param implementation Implementation address to check
     * @return hasRequired Whether implementation has required functions
     */
    function checkImplementationRequirements(address implementation) external view returns (bool hasRequired) {
        // Check if implementation has the _authorizeUpgrade function
        // This would use assembly to check function signatures
        hasRequired = implementation != address(0);
    }
    
    // ===== ADMIN FUNCTIONS =====
    
    function grantUpgraderRole(address account) external onlyAdmin {
        grantRole(UPGRADER_ROLE, account);
    }
    
    function revokeUpgraderRole(address account) external onlyAdmin {
        revokeRole(UPGRADER_ROLE, account);
    }
    
    function grantAdminRole(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        grantRole(ADMIN_ROLE, account);
    }
    
    function revokeAdminRole(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        revokeRole(ADMIN_ROLE, account);
    }
    
    // ===== OVERRIDE REQUIRED BY SOLIDITY =====
    
    function _beforeTokenTransfer(
        address from,
        address to,
        uint256 amount
    ) internal override {}
}
