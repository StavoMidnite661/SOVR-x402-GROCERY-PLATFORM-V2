// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts-upgradeable/token/ERC20/ERC20Upgradeable.sol";
import "@openzeppelin/contracts-upgradeable/token/ERC20/extensions/ERC20PausableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/token/ERC20/extensions/ERC20BurnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/token/ERC20/extensions/ERC20CappedUpgradeable.sol";
import "./BaseSecurityContract.sol";

/**
 * @title SecureToken
 * @dev Secure ERC20 token implementation with comprehensive security features:
 * - Inherits all security patterns from BaseSecurityContract
 * - Implements minting/burning with role restrictions
 * - Includes transaction limits and compliance checks
 * - Anti-spam protection and transaction validation
 */
contract SecureToken is 
    ERC20Upgradeable, 
    ERC20PausableUpgradeable,
    ERC20BurnableUpgradeable,
    ERC20CappedUpgradeable,
    BaseSecurityContract
{
    using SafeMathUpgradeable for uint256;

    // Token configuration
    string public constant TOKEN_NAME = "Secure Token";
    string public constant TOKEN_SYMBOL = "STKN";
    uint256 public constant TOKEN_CAP = 1000000000e18; // 1 billion tokens
    
    // Transaction limits
    uint256 public maxTransactionAmount;
    uint256 public maxDailyTransfer;
    uint256 public dailyTransferResetTime;
    
    // Track daily transfers
    mapping(address => uint256) public dailyTransferred;
    
    // Compliance tracking
    mapping(address => bool) public whitelistedAddresses;
    mapping(address => bool) public blacklistedAddresses;
    mapping(address => bool) public frozenAccounts;
    
    // Events
    event TokenMinted(address indexed to, uint256 amount, address indexed minter);
    event TokenBurned(address indexed from, uint256 amount, address indexed burner);
    event AddressWhitelisted(address indexed account, bool status);
    event AddressBlacklisted(address indexed account, bool status);
    event AccountFrozen(address indexed account, bool frozen);
    event TransactionLimitUpdated(uint256 oldLimit, uint256 newLimit);
    event DailyTransferLimitUpdated(uint256 oldLimit, uint256 newLimit);
    event ComplianceCheck(address indexed from, address indexed to, bool passed);

    // Custom errors
    error ExceedsTransactionLimit(uint256 amount, uint256 limit);
    error ExceedsDailyLimit(uint256 amount, uint256 dailyLimit, uint256 alreadyTransferred);
    error AccountFrozen(address account);
    error BlacklistedAddress(address account);
    error NotWhitelisted(address account);
    error ComplianceCheckFailed();
    error ExceedsCap(uint256 amount, uint256 cap);

    modifier onlyMinter() {
        if (!hasRole(COMPLIANCE_ROLE, msg.sender) && 
            !hasRole(ADMIN_ROLE, msg.sender)) {
            revert UnauthorizedAccess(msg.sender, COMPLIANCE_ROLE);
        }
        _;
    }

    modifier onlyBurner() {
        if (!hasRole(ADMIN_ROLE, msg.sender)) {
            revert UnauthorizedAccess(msg.sender, ADMIN_ROLE);
        }
        _;
    }

    modifier whenNotFrozen(address account) {
        if (frozenAccounts[account]) {
            revert AccountFrozen(account);
        }
        _;
    }

    modifier notBlacklisted(address account) {
        if (blacklistedAddresses[account]) {
            revert BlacklistedAddress(account);
        }
        _;
    }

    modifier complianceCheck(address from, address to) {
        if (!_checkCompliance(from, to)) {
            revert ComplianceCheckFailed();
        }
        _;
    }

    modifier validTransactionAmount(uint256 amount) {
        if (maxTransactionAmount > 0 && amount > maxTransactionAmount) {
            revert ExceedsTransactionLimit(amount, maxTransactionAmount);
        }
        _;
    }

    modifier resetDailyTransferIfNeeded(address sender) {
        if (block.timestamp >= dailyTransferResetTime[sender]) {
            dailyTransferred[sender] = 0;
            dailyTransferResetTime[sender] = block.timestamp + 1 days;
        }
        _;
    }

    // Initialize function
    function initialize(
        address admin,
        address initialAccount,
        uint256 initialSupply
    ) public virtual initializer {
        __BaseSecurityContract_init(admin);
        __ERC20_init(TOKEN_NAME, TOKEN_SYMBOL);
        __ERC20Pausable_init();
        __ERC20Burnable_init();
        __ERC20Capped_init(TOKEN_CAP);

        maxTransactionAmount = 1000000e18; // 1 million tokens default
        maxDailyTransfer = 10000000e18; // 10 million tokens default

        // Mint initial supply
        _mint(initialAccount, initialSupply);
        
        // Set up compliance roles
        _setupRole(COMPLIANCE_ROLE, admin);
    }

    // Overridden transfer function with security checks
    function transfer(address to, uint256 amount)
        public
        override
        whenNotPaused
        whenNotFrozen(msg.sender)
        whenNotFrozen(to)
        notBlacklisted(msg.sender)
        notBlacklisted(to)
        nonReentrant
        complianceCheck(msg.sender, to)
        validTransactionAmount(amount)
        resetDailyTransferIfNeeded(msg.sender)
        returns (bool)
    {
        _checkDailyTransferLimit(msg.sender, amount);
        _checkWhitelistRequirements(msg.sender, to);

        bool success = super.transfer(to, amount);
        
        if (success) {
            _updateDailyTransfer(msg.sender, amount);
        }

        return success;
    }

    // Overridden transferFrom function with security checks
    function transferFrom(address from, address to, uint256 amount)
        public
        override
        whenNotPaused
        whenNotFrozen(from)
        whenNotFrozen(to)
        notBlacklisted(from)
        notBlacklisted(to)
        nonReentrant
        complianceCheck(from, to)
        validTransactionAmount(amount)
        resetDailyTransferIfNeeded(from)
        returns (bool)
    {
        _checkDailyTransferLimit(from, amount);
        _checkWhitelistRequirements(from, to);

        bool success = super.transferFrom(from, to, amount);
        
        if (success) {
            _updateDailyTransfer(from, amount);
        }

        return success;
    }

    // Mint function with role restriction and cap check
    function mint(address to, uint256 amount)
        external
        onlyMinter
        validAddress(to)
        nonReentrant
        whenNotPaused
        returns (bool)
    {
        if (totalSupply().add(amount) > cap()) {
            revert ExceedsCap(amount, cap());
        }

        _mint(to, amount);
        emit TokenMinted(to, amount, msg.sender);
        
        return true;
    }

    // Burn function with role restriction
    function burn(uint256 amount)
        public
        override
        onlyBurner
        validValue(amount)
        nonReentrant
        whenNotPaused
    {
        _burn(msg.sender, amount);
        emit TokenBurned(msg.sender, amount, msg.sender);
    }

    // Emergency burn for frozen accounts
    function emergencyBurn(address account, uint256 amount)
        external
        onlyAdmin
        validAddress(account)
        validValue(amount)
        nonReentrant
    {
        require(frozenAccounts[account], "Account not frozen");
        require(balanceOf(account) >= amount, "Insufficient balance");
        
        _burn(account, amount);
        emit TokenBurned(account, amount, msg.sender);
    }

    // Compliance management functions
    function whitelistAddress(address account, bool whitelisted)
        external
        onlyAdmin
        validAddress(account)
    {
        whitelistedAddresses[account] = whitelisted;
        emit AddressWhitelisted(account, whitelisted);
    }

    function blacklistAddress(address account, bool blacklisted)
        external
        onlyAdmin
        validAddress(account)
    {
        blacklistedAddresses[account] = blacklisted;
        emit AddressBlacklisted(account, blacklisted);
    }

    function freezeAccount(address account, bool frozen)
        external
        onlyAdmin
        validAddress(account)
    {
        frozenAccounts[account] = frozen;
        emit AccountFrozen(account, frozen);
    }

    // Transaction limit management
    function setMaxTransactionAmount(uint256 newLimit)
        external
        onlyAdmin
        validValue(newLimit)
    {
        uint256 oldLimit = maxTransactionAmount;
        maxTransactionAmount = newLimit;
        emit TransactionLimitUpdated(oldLimit, newLimit);
    }

    function setMaxDailyTransfer(uint256 newLimit)
        external
        onlyAdmin
        validValue(newLimit)
    {
        uint256 oldLimit = maxDailyTransfer;
        maxDailyTransfer = newLimit;
        emit DailyTransferLimitUpdated(oldLimit, newLimit);
    }

    // Internal compliance functions
    function _checkCompliance(address from, address to) 
        internal 
        view 
        returns (bool) 
    {
        // Check if from is whitelisted if required
        if (whitelistedAddresses[address(0)]) {
            if (!whitelistedAddresses[from] || !whitelistedAddresses[to]) {
                return false;
            }
        }

        // Check blacklist
        if (blacklistedAddresses[from] || blacklistedAddresses[to]) {
            return false;
        }

        return true;
    }

    function _checkDailyTransferLimit(address sender, uint256 amount) 
        internal 
        view 
    {
        if (maxDailyTransfer > 0) {
            uint256 totalToTransfer = dailyTransferred[sender].add(amount);
            if (totalToTransfer > maxDailyTransfer) {
                revert ExceedsDailyLimit(amount, maxDailyTransfer, dailyTransferred[sender]);
            }
        }
    }

    function _updateDailyTransfer(address sender, uint256 amount) 
        internal 
    {
        dailyTransferred[sender] = dailyTransferred[sender].add(amount);
    }

    function _checkWhitelistRequirements(address from, address to) 
        internal 
        view 
    {
        // Add specific whitelist requirements logic here
        if (whitelistedAddresses[address(0)]) {
            if (!whitelistedAddresses[from]) {
                revert NotWhitelisted(from);
            }
            if (!whitelistedAddresses[to]) {
                revert NotWhitelisted(to);
            }
        }
    }

    // Override required by Solidity
    function _beforeTokenTransfer(
        address from,
        address to,
        uint256 amount
    ) internal override(ERC20Upgradeable, ERC20PausableUpgradeable) {
        super._beforeTokenTransfer(from, to, amount);
    }
}