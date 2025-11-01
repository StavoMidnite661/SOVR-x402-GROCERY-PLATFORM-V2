// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "../security/BaseSecurityContract.sol";
import "@openzeppelin/contracts-upgradeable/token/ERC20/ERC20Upgradeable.sol";

/**
 * @title MockSecureContract
 * @dev Mock contract for testing security patterns
 */
contract MockSecureContract is BaseSecurityContract, ERC20Upgradeable {
    using SafeMathUpgradeable for uint256;

    uint256 public value;
    
    event ValueUpdated(uint256 oldValue, uint256 newValue, address indexed updater);

    modifier validValue(uint256 _value) {
        require(_value > 0, "Value must be greater than 0");
        _;
    }

    function initialize(address admin) public initializer {
        __BaseSecurityContract_init(admin);
        __ERC20_init("Mock Token", "MTKN");
        
        // Mint some test tokens
        _mint(admin, 1000000e18);
    }

    function setValue(uint256 _newValue) 
        external 
        onlyRole(COMPLIANCE_ROLE) 
        validValue(_newValue) 
        nonReentrant 
    {
        emit ValueUpdated(value, _newValue, msg.sender);
        value = _newValue;
    }

    function getValue() external view returns (uint256) {
        return value;
    }

    // Reentrancy test function
    function deposit() external payable {
        value = value.add(msg.value);
    }

    function withdraw() external nonReentrant {
        uint256 amount = value;
        value = 0;
        (bool success, ) = msg.sender.call{value: amount}("");
        require(success, "Withdrawal failed");
    }

    // Function that can be called by authorized contracts only
    function authorizedOnlyFunction() 
        external 
        onlyAuthorizedContract 
    {
        // Do something that requires authorization
        value = value.add(1);
    }

    // Override required by Solidity
    function _beforeTokenTransfer(
        address from,
        address to,
        uint256 amount
    ) internal override(ERC20Upgradeable) {
        super._beforeTokenTransfer(from, to, amount);
    }
}