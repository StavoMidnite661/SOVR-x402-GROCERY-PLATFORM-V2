// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/**
 * @title ISOVRToken
 * @dev Interface for SOVR ERC-20 token with compliance features and burn mechanisms
 */
interface ISOVRToken is IERC20 {
    // Roles
    bytes32 constant MINTER_ROLE = keccak256("MINTER_ROLE");
    bytes32 constant BURNER_ROLE = keccak256("BURNER_ROLE");
    bytes32 constant PAUSER_ROLE = keccak256("PAUSER_ROLE");
    bytes32 constant COMPLIANCE_ROLE = keccak256("COMPLIANCE_ROLE");
    bytes32 constant GROCERY_PROCESSOR_ROLE = keccak256("GROCERY_PROCESSOR_ROLE");

    // Compliance check result
    enum ComplianceResult {
        ALLOW,
        DENY,
        NEED_DATA
    }

    // Events
    event Mint(address indexed to, uint256 amount, string reason);
    event Burn(address indexed from, uint256 amount, string reason);
    event ComplianceCheck(address indexed from, address indexed to, ComplianceResult result);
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
    event TransferWithCompliance(
        address indexed from,
        address indexed to,
        uint256 amount,
        bytes32 indexed idempotencyKey,
        ComplianceResult complianceResult
    );
    event RoleGranted(bytes32 indexed role, address indexed account, address indexed admin);
    event RoleRevoked(bytes32 indexed role, address indexed account, address indexed admin);
    event Paused(address indexed account, string reason);
    event Unpaused(address indexed account, string reason);
    event SupplyCapUpdated(uint256 newCap, address indexed admin);
    event BurnBudgetUpdated(uint256 epochId, uint256 newBudget, address indexed admin);

    // Structs
    struct ComplianceCheckData {
        address from;
        address to;
        uint256 amount;
        bytes context;
        address complianceValidator;
    }

    // Core ERC-20 functions
    function mint(address to, uint256 amount, string calldata reason) external;
    function burn(uint256 amount, string calldata reason) external;
    function burnFrom(address account, uint256 amount, string calldata reason) external;

    // Compliance functions
    function checkTransferCompliance(address from, address to, bytes calldata context) 
        external view returns (ComplianceResult);
    
    // Supply management
    function totalSupplyCap() external view returns (uint256);
    function currentBurnBudget() external view returns (uint256);
    function updateSupplyCap(uint256 newCap) external;
    function updateBurnBudget(uint256 epochId, uint256 newBudget) external;

    // State functions
    function paused() external view returns (bool);
    function hasRole(bytes32 role, address account) external view returns (bool);
    function getTransferRestrictions(address account) external view returns (uint8);

    // Batch operations
    function batchMint(address[] calldata recipients, uint256[] calldata amounts, string calldata reason) external;
    function batchBurn(address[] calldata accounts, uint256[] calldata amounts, string calldata reason) external;

    // Grocery-specific functions
    function processGroceryPayment(
        address _to,
        uint256 _amount,
        string calldata _orderId,
        uint256 _groceryCategories
    ) external returns (bool);
    
    function batchProcessGroceryPayments(
        address[] calldata _recipients,
        uint256[] calldata _amounts,
        string[] calldata _orderIds,
        uint256[] calldata _groceryCategoriesArray
    ) external returns (bool);
    
    function getUserGroceryVolume(address _user) external view returns (uint256);
    
    function getUserLastGroceryTransaction(address _user) external view returns (uint256);
    
    function validateGroceryTransaction(uint256 _amount, uint256 _tokenPriceUSD) external pure returns (bool);
    
    function MAX_GROCERY_TRANSACTION() external view returns (uint256);
    
    function GROCERY_TRANSACTION_LIMIT_USD() external view returns (uint256);

    // Transfer with idempotency
    function transferWithCompliance(
        address to,
        uint256 amount,
        bytes32 idempotencyKey,
        bytes calldata complianceData
    ) external returns (bool);
}
