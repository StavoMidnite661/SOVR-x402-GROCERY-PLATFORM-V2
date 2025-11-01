// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Pausable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/structs/EnumerableSet.sol";
import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

import "./interfaces/ISOVRToken.sol";

/**
 * @title SOVRToken
 * @dev ERC-20 compliant SOVR token with burn mechanisms and compliance features
 * Implements role-based access control, pausability, and event-driven compliance checks
 */
contract SOVRToken is ISOVRToken, ERC20, ERC20Burnable, ERC20Pausable, AccessControl, ReentrancyGuard {
    using EnumerableSet for EnumerableSet.AddressSet;
    using ECDSA for bytes32;

    // Supply management
    uint256 public totalSupplyCap;
    uint256 public currentBurnBudget;
    uint256 public currentEpoch;
    uint256 public epochDuration;
    uint256 public lastEpochReset;
    
    // Compliance
    mapping(address => uint8) public transferRestrictions; // Bit flags for different restrictions
    mapping(bytes32 => bool) public processedIdempotencyKeys;
    
    // Burn tracking
    mapping(uint256 => uint256) public burnBudgetsByEpoch;
    
    // Compliance validators
    EnumerableSet.AddressSet private complianceValidators;
    
    // Constants
    uint256 public constant MAX_SUPPLY_CAP = 1000000000 * 10**18; // 1 billion tokens
    uint256 public constant MAX_BURN_BUDGET = 10000000 * 10**18; // 10 million tokens per epoch
    
    // Events
    event EpochUpdated(uint256 indexed newEpoch, uint256 timestamp);
    event TransferRestrictionsUpdated(address indexed account, uint8 restrictions, address indexed admin);
    event ComplianceValidatorAdded(address indexed validator, address indexed admin);
    event ComplianceValidatorRemoved(address indexed validator, address indexed admin);
    
    constructor(
        string memory name_,
        string memory symbol_,
        uint256 initialSupply_,
        uint256 supplyCap_,
        uint256 epochDuration_
    ) ERC20(name_, symbol_) {
        require(supplyCap_ <= MAX_SUPPLY_CAP, "SOVR: Supply cap exceeds maximum");
        require(epochDuration_ > 0, "SOVR: Epoch duration must be > 0");
        
        // Initialize roles
        _setupRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _setupRole(MINTER_ROLE, msg.sender);
        _setupRole(BURNER_ROLE, msg.sender);
        _setupRole(PAUSER_ROLE, msg.sender);
        _setupRole(COMPLIANCE_ROLE, msg.sender);
        
        // Set initial supply
        uint256 mintAmount = initialSupply_;
        _mint(msg.sender, mintAmount);
        
        // Set supply cap and epoch parameters
        totalSupplyCap = supplyCap_;
        epochDuration = epochDuration_;
        lastEpochReset = block.timestamp;
        currentEpoch = 1;
        currentBurnBudget = MAX_BURN_BUDGET;
        burnBudgetsByEpoch[1] = MAX_BURN_BUDGET;
        
        emit Transfer(address(0), msg.sender, mintAmount);
        emit Mint(msg.sender, mintAmount, "Initial distribution");
        emit EpochUpdated(currentEpoch, block.timestamp);
    }
    
    // Override required by Solidity for multiple inheritance
    function _beforeTokenTransfer(
        address from,
        address to,
        uint256 amount
    ) internal override(ERC20, ERC20Pausable) {
        super._beforeTokenTransfer(from, to, amount);
    }
    
    // Custom transfer with compliance checks
    function transferWithCompliance(
        address to,
        uint256 amount,
        bytes32 idempotencyKey,
        bytes calldata complianceData
    ) external override nonReentrant whenNotPaused returns (bool) {
        require(idempotencyKey != bytes32(0), "SOVR: Invalid idempotency key");
        require(!processedIdempotencyKeys[idempotencyKey], "SOVR: Duplicate idempotency key");
        
        processedIdempotencyKeys[idempotencyKey] = true;
        
        ComplianceResult result = checkTransferCompliance(msg.sender, to, complianceData);
        
        if (result == ComplianceResult.DENY) {
            emit ComplianceCheck(msg.sender, to, result);
            processedIdempotencyKeys[idempotencyKey] = false; // Revert on deny
            revert("SOVR: Transfer denied by compliance");
        }
        
        bool success = _transfer(msg.sender, to, amount);
        
        emit TransferWithCompliance(msg.sender, to, amount, idempotencyKey, result);
        emit ComplianceCheck(msg.sender, to, result);
        
        return success;
    }
    
    // Mint function with role control and supply cap
    function mint(address to, uint256 amount, string calldata reason) 
        external override 
        onlyRole(MINTER_ROLE) 
        nonReentrant 
        whenNotPaused 
    {
        require(to != address(0), "SOVR: Cannot mint to zero address");
        require(amount > 0, "SOVR: Cannot mint zero amount");
        require(totalSupply() + amount <= totalSupplyCap, "SOVR: Exceeds supply cap");
        
        _mint(to, amount);
        
        emit Mint(to, amount, reason);
        emit Transfer(address(0), to, amount);
    }
    
    // Burn function with role control and burn budget
    function burn(uint256 amount, string calldata reason) 
        external override 
        nonReentrant 
        whenNotPaused 
    {
        _burnWithBudget(msg.sender, amount, reason);
    }
    
    // Burn from function with allowance and budget
    function burnFrom(address account, uint256 amount, string calldata reason) 
        external override 
        nonReentrant 
        whenNotPaused 
    {
        uint256 currentAllowance = allowance(account, msg.sender);
        require(currentAllowance >= amount, "SOVR: Insufficient allowance");
        
        _approve(account, msg.sender, currentAllowance - amount);
        _burnWithBudget(account, amount, reason);
    }
    
    // Internal burn function with budget checking
    function _burnWithBudget(address account, uint256 amount, string calldata reason) internal {
        require(amount > 0, "SOVR: Cannot burn zero amount");
        require(amount <= currentBurnBudget, "SOVR: Exceeds burn budget");
        require(totalSupply() - amount >= 1000000 * 10**18, "SOVR: Cannot burn below minimum supply"); // Keep at least 1M tokens
        
        _burn(account, amount);
        currentBurnBudget -= amount;
        
        emit Burn(account, amount, reason);
        emit Transfer(account, address(0), amount);
    }
    
    // Check transfer compliance
    function checkTransferCompliance(address from, address to, bytes calldata context) 
        public view override returns (ComplianceResult) 
    {
        // Basic checks
        if (from == address(0) || to == address(0)) {
            return ComplianceResult.DENY;
        }
        
        // Check transfer restrictions on from address
        uint8 restrictions = transferRestrictions[from];
        if (restrictions & 0x01 != 0) return ComplianceResult.DENY; // Full restriction
        
        // Check compliance validators if any are set
        if (complianceValidators.length() > 0) {
            // For now, allow transfers unless explicitly restricted
            // In production, this would integrate with actual compliance services
            return ComplianceResult.ALLOW;
        }
        
        return ComplianceResult.ALLOW;
    }
    
    // Update supply cap (only admin)
    function updateSupplyCap(uint256 newCap) external override onlyRole(DEFAULT_ADMIN_ROLE) {
        require(newCap >= totalSupply(), "SOVR: New cap must be >= current supply");
        require(newCap <= MAX_SUPPLY_CAP, "SOVR: New cap exceeds maximum");
        
        uint256 oldCap = totalSupplyCap;
        totalSupplyCap = newCap;
        
        emit SupplyCapUpdated(newCap, msg.sender);
    }
    
    // Update burn budget for current or future epoch
    function updateBurnBudget(uint256 epochId, uint256 newBudget) 
        external override 
        onlyRole(DEFAULT_ADMIN_ROLE) 
    {
        require(newBudget <= MAX_BURN_BUDGET, "SOVR: Budget exceeds maximum");
        require(epochId >= currentEpoch, "SOVR: Cannot update past epochs");
        
        burnBudgetsByEpoch[epochId] = newBudget;
        
        // If updating current epoch, update current budget
        if (epochId == currentEpoch) {
            currentBurnBudget = newBudget;
        }
        
        emit BurnBudgetUpdated(epochId, newBudget, msg.sender);
    }
    
    // Batch mint operations
    function batchMint(
        address[] calldata recipients, 
        uint256[] calldata amounts, 
        string calldata reason
    ) external override onlyRole(MINTER_ROLE) nonReentrant whenNotPaused {
        require(recipients.length == amounts.length, "SOVR: Array length mismatch");
        
        uint256 totalMintAmount = 0;
        for (uint256 i = 0; i < amounts.length; i++) {
            totalMintAmount += amounts[i];
        }
        
        require(totalSupply() + totalMintAmount <= totalSupplyCap, "SOVR: Exceeds supply cap");
        
        for (uint256 i = 0; i < recipients.length; i++) {
            require(recipients[i] != address(0), "SOVR: Cannot mint to zero address");
            require(amounts[i] > 0, "SOVR: Cannot mint zero amount");
            
            _mint(recipients[i], amounts[i]);
            emit Mint(recipients[i], amounts[i], reason);
            emit Transfer(address(0), recipients[i], amounts[i]);
        }
    }
    
    // Batch burn operations
    function batchBurn(
        address[] calldata accounts, 
        uint256[] calldata amounts, 
        string calldata reason
    ) external override onlyRole(BURNER_ROLE) nonReentrant whenNotPaused {
        require(accounts.length == amounts.length, "SOVR: Array length mismatch");
        
        for (uint256 i = 0; i < accounts.length; i++) {
            _burnWithBudget(accounts[i], amounts[i], reason);
        }
    }
    
    // Update epoch and reset burn budget
    function updateEpoch() external {
        require(block.timestamp >= lastEpochReset + epochDuration, "SOVR: Epoch not ready to reset");
        
        currentEpoch += 1;
        lastEpochReset = block.timestamp;
        currentBurnBudget = burnBudgetsByEpoch[currentEpoch];
        if (currentBurnBudget == 0) {
            currentBurnBudget = MAX_BURN_BUDGET; // Fallback to default
            burnBudgetsByEpoch[currentEpoch] = MAX_BURN_BUDGET;
        }
        
        emit EpochUpdated(currentEpoch, block.timestamp);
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
        require(complianceValidators.add(validator), "SOVR: Validator already added");
        emit ComplianceValidatorAdded(validator, msg.sender);
    }
    
    function removeComplianceValidator(address validator) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(complianceValidators.remove(validator), "SOVR: Validator not found");
        emit ComplianceValidatorRemoved(validator, msg.sender);
    }
    
    // View functions
    function getTransferRestrictions(address account) external view override returns (uint8) {
        return transferRestrictions[account];
    }
    
    function getComplianceValidators() external view returns (address[] memory) {
        return complianceValidators.values();
    }
    
    function getBurnBudgetForEpoch(uint256 epochId) external view returns (uint256) {
        return burnBudgetsByEpoch[epochId];
    }
    
    // Override required by Solidity
    function supportsInterface(bytes4 interfaceId) 
        public view override(AccessControl, ERC20) 
        returns (bool) 
    {
        return super.supportsInterface(interfaceId);
    }
}
