// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Pausable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";

import "./interfaces/ISOVRToken.sol";

/**
 * @title SOVRGroceryToken
 * @dev Specialized ERC-20 token for grocery delivery payments with x402 integration
 * Implements $5,000 transaction limits, compliance checks, and grocery volume tracking
 */
contract SOVRGroceryToken is ISOVRToken, ERC20, ERC20Burnable, ERC20Pausable, AccessControl, ReentrancyGuard {
    using EnumerableSet for EnumerableSet.AddressSet;

    // Grocery-specific constants
    uint256 public constant MAX_GROCERY_TRANSACTION = 5000 * 10**18; // $5,000 limit per transaction
    uint256 public constant GROCERY_TRANSACTION_LIMIT_USD = 5000; // USD equivalent for validation
    
    // Storage
    mapping(address => uint256) public userGroceryVolume; // Track grocery spending volume per user
    mapping(address => uint256) public userLastGroceryTransaction; // Last transaction timestamp
    mapping(address => uint8) public transferRestrictions; // Bit flags for different restrictions
    mapping(bytes32 => bool) public processedIdempotencyKeys;
    
    // Compliance validators
    EnumerableSet.AddressSet private complianceValidators;
    
    // Events for x402 integration
    event GroceryPaymentProcessed(
        address indexed payer,
        address indexed payee,
        uint256 amount,
        string indexed orderId,
        uint256 groceryCategories,
        bool compliancePassed
    );
    
    event ComplianceCheckPassed(
        address indexed payer,
        address indexed payee,
        uint256 amount,
        string indexed orderId,
        string reason
    );
    
    event ComplianceCheckFailed(
        address indexed payer,
        address indexed payee,
        uint256 amount,
        string indexed orderId,
        string reason
    );
    
    event GroceryVolumeUpdated(
        address indexed user,
        uint256 newVolume,
        uint256 category
    );

    constructor(
        string memory name_,
        string memory symbol_,
        uint256 initialSupply_,
        address[] memory initialRecipients,
        uint256[] memory recipientAmounts
    ) ERC20(name_, symbol_) {
        require(initialRecipients.length == recipientAmounts.length, "Array length mismatch");
        
        // Initialize roles
        _setupRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _setupRole(MINTER_ROLE, msg.sender);
        _setupRole(BURNER_ROLE, msg.sender);
        _setupRole(PAUSER_ROLE, msg.sender);
        _setupRole(COMPLIANCE_ROLE, msg.sender);
        _setupRole(GROCERY_PROCESSOR_ROLE, msg.sender);
        
        // Mint initial supply to recipients
        for (uint256 i = 0; i < initialRecipients.length; i++) {
            require(initialRecipients[i] != address(0), "Invalid recipient address");
            require(recipientAmounts[i] > 0, "Invalid amount");
            _mint(initialRecipients[i], recipientAmounts[i]);
        }
        
        emit Transfer(address(0), msg.sender, initialSupply_);
    }
    
    // Override required by Solidity for multiple inheritance
    function _beforeTokenTransfer(
        address from,
        address to,
        uint256 amount
    ) internal override(ERC20, ERC20Pausable) {
        super._beforeTokenTransfer(from, to, amount);
    }
    
    /**
     * @dev Process grocery payment with x402 integration and compliance checks
     * @param _to Payee address (store/farmer)
     * @param _amount Amount in SOVR tokens
     * @param _orderId Unique order identifier
     * @param _groceryCategories Bitmask of grocery categories (1=fruits, 2=vegetables, 4=dairy, etc.)
     */
    function processGroceryPayment(
        address _to,
        uint256 _amount,
        string calldata _orderId,
        uint256 _groceryCategories
    ) external override nonReentrant whenNotPaused returns (bool) {
        require(_to != address(0), "Invalid payee address");
        require(_amount > 0, "Amount must be greater than 0");
        require(_orderId.length > 0, "Order ID is required");
        require(_amount <= MAX_GROCERY_TRANSACTION, "Transaction exceeds $5,000 limit");
        
        // Check compliance before transfer
        if (!_checkGroceryCompliance(msg.sender, _to, _amount, _groceryCategories)) {
            emit ComplianceCheckFailed(msg.sender, _to, _amount, _orderId, "Compliance check failed");
            revert("Grocery payment compliance check failed");
        }
        
        // Update grocery volume tracking
        _updateGroceryVolume(msg.sender, _amount, _groceryCategories);
        userLastGroceryTransaction[msg.sender] = block.timestamp;
        
        // Perform the transfer
        bool success = _transfer(msg.sender, _to, _amount);
        require(success, "Transfer failed");
        
        // Emit events for x402 integration and analytics
        emit GroceryPaymentProcessed(msg.sender, _to, _amount, _orderId, _groceryCategories, true);
        emit Transfer(msg.sender, _to, _amount);
        
        return true;
    }
    
    /**
     * @dev Batch process grocery payments for multiple orders
     * @param _recipients Array of payee addresses
     * @param _amounts Array of amounts in SOVR tokens
     * @param _orderIds Array of order identifiers
     * @param _groceryCategoriesArray Array of grocery category bitmasks
     */
    function batchProcessGroceryPayments(
        address[] calldata _recipients,
        uint256[] calldata _amounts,
        string[] calldata _orderIds,
        uint256[] calldata _groceryCategoriesArray
    ) external override nonReentrant whenNotPaused returns (bool) {
        require(_recipients.length == _amounts.length, "Array length mismatch");
        require(_recipients.length == _orderIds.length, "Array length mismatch");
        require(_recipients.length == _groceryCategoriesArray.length, "Array length mismatch");
        
        uint256 totalAmount = 0;
        for (uint256 i = 0; i < _amounts.length; i++) {
            require(_amounts[i] <= MAX_GROCERY_TRANSACTION, "Individual transaction exceeds limit");
            totalAmount += _amounts[i];
        }
        
        // Process each payment
        for (uint256 i = 0; i < _recipients.length; i++) {
            require(_recipients[i] != address(0), "Invalid payee address");
            require(_amounts[i] > 0, "Amount must be greater than 0");
            
            if (!_checkGroceryCompliance(msg.sender, _recipients[i], _amounts[i], _groceryCategoriesArray[i])) {
                emit ComplianceCheckFailed(msg.sender, _recipients[i], _amounts[i], _orderIds[i], "Batch compliance check failed");
                revert("Batch grocery payment compliance check failed");
            }
            
            _updateGroceryVolume(msg.sender, _amounts[i], _groceryCategoriesArray[i]);
            _transfer(msg.sender, _recipients[i], _amounts[i]);
            
            emit GroceryPaymentProcessed(msg.sender, _recipients[i], _amounts[i], _orderIds[i], _groceryCategoriesArray[i], true);
        }
        
        return true;
    }
    
    /**
     * @dev Check grocery-specific compliance requirements
     */
    function _checkGroceryCompliance(
        address _payer,
        address _payee,
        uint256 _amount,
        uint256 _groceryCategories
    ) internal view returns (bool) {
        // Check for transfer restrictions
        uint8 restrictions = transferRestrictions[_payer];
        if (restrictions & 0x01 != 0) return false; // Full restriction
        
        // Check transaction amount against $5,000 limit
        if (_amount > MAX_GROCERY_TRANSACTION) return false;
        
        // Check for valid grocery categories (must be at least one category)
        if (_groceryCategories == 0) return false;
        
        // Check user volume limits if needed (can be extended)
        // For now, allow transactions as long as they meet other criteria
        
        // Allow compliance validators to override if needed
        if (complianceValidators.length() > 0) {
            // In production, this would call external compliance services
            return true;
        }
        
        return true;
    }
    
    /**
     * @dev Update user's grocery spending volume and track categories
     */
    function _updateGroceryVolume(address _user, uint256 _amount, uint256 _categories) internal {
        userGroceryVolume[_user] += _amount;
        
        emit GroceryVolumeUpdated(_user, userGroceryVolume[_user], _categories);
    }
    
    /**
     * @dev Get user's total grocery spending volume
     */
    function getUserGroceryVolume(address _user) external view override returns (uint256) {
        return userGroceryVolume[_user];
    }
    
    /**
     * @dev Get user's last grocery transaction timestamp
     */
    function getUserLastGroceryTransaction(address _user) external view override returns (uint256) {
        return userLastGroceryTransaction[_user];
    }
    
    /**
     * @dev Validate grocery transaction amount against USD limit
     */
    function validateGroceryTransaction(uint256 _amount, uint256 _tokenPriceUSD) external pure override returns (bool) {
        // Assuming _tokenPriceUSD is price per token in USD (e.g., 0.5 USD per token)
        // Convert to USD equivalent and check against $5,000 limit
        uint256 amountUSD = (_amount * _tokenPriceUSD) / 10**18;
        return amountUSD <= GROCERY_TRANSACTION_LIMIT_USD;
    }
    
    // Standard ERC-20 functions with grocery compliance
    function transferWithCompliance(
        address to,
        uint256 amount,
        bytes32 idempotencyKey,
        bytes calldata complianceData
    ) external override nonReentrant whenNotPaused returns (bool) {
        require(idempotencyKey != bytes32(0), "Invalid idempotency key");
        require(!processedIdempotencyKeys[idempotencyKey], "Duplicate idempotency key");
        
        processedIdempotencyKeys[idempotencyKey] = true;
        
        ComplianceResult result = checkTransferCompliance(msg.sender, to, complianceData);
        
        if (result == ComplianceResult.DENY) {
            emit ComplianceCheck(msg.sender, to, result);
            processedIdempotencyKeys[idempotencyKey] = false;
            revert("Transfer denied by compliance");
        }
        
        bool success = _transfer(msg.sender, to, amount);
        
        emit TransferWithCompliance(msg.sender, to, amount, idempotencyKey, result);
        emit ComplianceCheck(msg.sender, to, result);
        
        return success;
    }
    
    // Mint function with role control
    function mint(address to, uint256 amount, string calldata reason) 
        external override 
        onlyRole(MINTER_ROLE) 
        nonReentrant 
        whenNotPaused 
    {
        require(to != address(0), "Cannot mint to zero address");
        require(amount > 0, "Cannot mint zero amount");
        
        _mint(to, amount);
        
        emit Mint(to, amount, reason);
        emit Transfer(address(0), to, amount);
    }
    
    // Burn function
    function burn(uint256 amount, string calldata reason) 
        external override 
        nonReentrant 
        whenNotPaused 
    {
        _burn(msg.sender, amount);
        
        emit Burn(msg.sender, amount, reason);
        emit Transfer(msg.sender, address(0), amount);
    }
    
    // Check transfer compliance
    function checkTransferCompliance(address from, address to, bytes calldata context) 
        public view override returns (ComplianceResult) 
    {
        if (from == address(0) || to == address(0)) {
            return ComplianceResult.DENY;
        }
        
        uint8 restrictions = transferRestrictions[from];
        if (restrictions & 0x01 != 0) return ComplianceResult.DENY;
        
        if (complianceValidators.length() > 0) {
            return ComplianceResult.ALLOW;
        }
        
        return ComplianceResult.ALLOW;
    }
    
    // Pause/unpause functions
    function pause(string calldata reason) external onlyRole(PAUSER_ROLE) {
        _pause();
        emit Paused(msg.sender, reason);
    }
    
    function unpause(string calldata reason) external onlyRole(PAUSER_ROLE) {
        _unpause();
        emit Unpaused(msg.sender, reason);
    }
    
    // Transfer restrictions management
    function setTransferRestrictions(address account, uint8 restrictions) 
        external onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        transferRestrictions[account] = restrictions;
        emit TransferRestrictionsUpdated(account, restrictions, msg.sender);
    }
    
    // Compliance validator management
    function addComplianceValidator(address validator) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(complianceValidators.add(validator), "Validator already added");
        emit ComplianceValidatorAdded(validator, msg.sender);
    }
    
    function removeComplianceValidator(address validator) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(complianceValidators.remove(validator), "Validator not found");
        emit ComplianceValidatorRemoved(validator, msg.sender);
    }
    
    // View functions
    function getTransferRestrictions(address account) external view override returns (uint8) {
        return transferRestrictions[account];
    }
    
    function getComplianceValidators() external view returns (address[] memory) {
        return complianceValidators.values();
    }
    
    // Override required by Solidity
    function supportsInterface(bytes4 interfaceId) 
        public view override(AccessControl, ERC20) 
        returns (bool) 
    {
        return super.supportsInterface(interfaceId);
    }
}