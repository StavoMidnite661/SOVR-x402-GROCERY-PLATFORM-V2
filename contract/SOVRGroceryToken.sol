// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/math/SafeMath.sol";

contract SOVRGroceryToken is ERC20, ERC20Burnable, Ownable {
    using SafeMath for uint256;

    // ========== PLATFORM-SPECIFIC FEATURES ==========
    address public immutable x402ComplianceContract;  // x402 compliance module
    uint256 public constant GROCERY_TX_LIMIT = 5000 * 1e18; // $5k max per grocery tx
    uint256 public groceryVolume; // Total SOVR spent on groceries

    // Events for Analytics (InstaCart Dashboard)
    event GroceryPaymentProcessed(
        address indexed user,
        uint256 amount,
        string orderId,
        string[] groceryCategories
    );
    event ComplianceCheckPassed(address indexed user, uint256 amount);
    event ComplianceCheckFailed(address indexed user, uint256 amount, string reason);

    // Constructor
    constructor(
        address _complianceContract,
        string memory _platformName
    ) ERC20("SOVR Grocery Token", "SOVR") {
        x402ComplianceContract = _complianceContract;
        _mint(msg.sender, 10_000_000 * 1e18);

        emit GroceryPaymentProcessed(
            msg.sender,
            0,
            string(abi.encodePacked("DEPLOYMENT:", _platformName, "-x402")),
            new string[](0)
        );
    }

    // Process grocery payment with x402 compliance
    function processGroceryPayment(
        address _to,
        uint256 _amount,
        string memory _orderId,
        string[] memory _groceryCategories
    ) external returns (bool success) {
        require(_to != address(0), "Invalid recipient");
        require(_amount > 0, "Amount must be > 0");
        require(_amount <= GROCERY_TX_LIMIT, "Exceeds grocery tx limit");

        if (!checkCompliance(msg.sender, _amount)) {
            revert("Compliance check failed");
        }

        _transfer(msg.sender, _to, _amount);
        groceryVolume = groceryVolume.add(_amount);

        emit GroceryPaymentProcessed(msg.sender, _amount, _orderId, _groceryCategories);
        emit ComplianceCheckPassed(msg.sender, _amount);

        return true;
    }

    // Batch payment processing for multiple grocery orders
    function batchProcessGroceryPayments(
        address[] calldata _to,
        uint256[] calldata _amount,
        string[] calldata _orderId,
        string[][] calldata _groceryCategories
    ) external returns (bool success) {
        require(_to.length == _amount.length, "Arrays length mismatch");
        require(_to.length == _orderId.length, "Arrays length mismatch");
        require(_to.length == _groceryCategories.length, "Arrays length mismatch");

        for (uint i = 0; i < _to.length; i++) {
            require(_to[i] != address(0), "Invalid recipient");
            require(_amount[i] > 0, "Amount must be > 0");
            require(_amount[i] <= GROCERY_TX_LIMIT, "Exceeds grocery tx limit");
            
            if (!checkCompliance(msg.sender, _amount[i])) {
                emit ComplianceCheckFailed(msg.sender, _amount[i], "Batch compliance failed");
                continue;
            }

            _transfer(msg.sender, _to[i], _amount[i]);
            groceryVolume = groceryVolume.add(_amount[i]);

            emit GroceryPaymentProcessed(msg.sender, _amount[i], _orderId[i], _groceryCategories[i]);
            emit ComplianceCheckPassed(msg.sender, _amount[i]);
        }

        return true;
    }

    // Compliance check - placeholder for x402 integration
    function checkCompliance(address _user, uint256 _amount) public view returns (bool) {
        // TODO: Integrate with real x402 compliance contract
        // Example: bool isCompliant = ICompliance(x402ComplianceContract).checkUser(_user, _amount);
        // return isCompliant;
        return true; // Mock: Assume compliant for testing
    }

    // Get grocery volume
    function getGroceryVolume() external view returns (uint256) {
        return groceryVolume;
    }

    // Emergency functions
    mapping(address => bool) public frozenAccounts;
    
    function freezeAccount(address _user) external onlyOwner {
        frozenAccounts[_user] = true;
    }

    function unfreezeAccount(address _user) external onlyOwner {
        frozenAccounts[_user] = false;
    }

    // Override transfer to enforce frozen accounts
    function _beforeTokenTransfer(
        address from,
        address to,
        uint256 amount
    ) internal virtual override {
        super._beforeTokenTransfer(from, to, amount);
        require(!frozenAccounts[from], "Account frozen");
        require(!frozenAccounts[to], "Recipient frozen");
    }
}