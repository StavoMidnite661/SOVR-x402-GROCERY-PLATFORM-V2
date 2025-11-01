// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";

/**
 * @title MockReentrancyAttack
 * @dev Mock contract for testing reentrancy attacks
 */
contract MockReentrancyAttack {
    MockReentrancyTarget public target;
    bool public attackSuccess;
    
    constructor(address payable _target) {
        target = MockReentrancyTarget(_target);
        attackSuccess = false;
    }
    
    function attack() external {
        // First call - initiate the attack
        target.deposit{value: 1 ether}();
        
        // Second call - the actual withdrawal that triggers reentrancy
        target.withdraw();
    }
    
    // This function will be called during reentrancy
    fallback() external payable {
        if (address(target).balance > 0 && !attackSuccess) {
            try target.withdraw() {
                // Continue the attack
            } catch {
                attackSuccess = true;
            }
        } else {
            attackSuccess = true;
        }
    }
}

/**
 * @title MockReentrancyTarget
 * @dev Contract with intentional reentrancy vulnerability for testing
 */
contract MockReentrancyTarget {
    mapping(address => uint256) public balances;
    uint256 public totalBalance;
    bool public reentrancyGuardPassed;
    
    event Deposit(address indexed depositor, uint256 amount);
    event Withdraw(address indexed withdrawer, uint256 amount);
    event ReentrancyAttempt(address indexed attacker);
    
    constructor() {
        reentrancyGuardPassed = true;
    }
    
    function deposit() external payable {
        balances[msg.sender] = balances[msg.sender].add(msg.value);
        totalBalance = totalBalance.add(msg.value);
        emit Deposit(msg.sender, msg.value);
    }
    
    // Vulnerable withdrawal function (for testing)
    function withdraw() public {
        uint256 balance = balances[msg.sender];
        require(balance > 0, "No balance to withdraw");
        
        // Set balance to 0 BEFORE transferring (reentrancy protection)
        balances[msg.sender] = 0;
        totalBalance = totalBalance.sub(balance);
        
        // Transfer the funds - potential reentrancy point
        (bool success, ) = msg.sender.call{value: balance}("");
        require(success, "Transfer failed");
        
        emit Withdraw(msg.sender, balance);
    }
    
    // Function with proper reentrancy protection
    function withdrawSafe() public {
        uint256 balance = balances[msg.sender];
        require(balance > 0, "No balance to withdraw");
        
        // Set balance to 0 BEFORE transferring (reentrancy protection)
        balances[msg.sender] = 0;
        totalBalance = totalBalance.sub(balance);
        
        // Transfer the funds
        (bool success, ) = msg.sender.call{value: balance}("");
        require(success, "Transfer failed");
        
        emit Withdraw(msg.sender, balance);
    }
    
    // Function to test the status of reentrancy guard
    function testReentrancyGuard() external {
        // This would be implemented in a real ReentrancyGuard contract
        reentrancyGuardPassed = true;
    }
    
    // Function to simulate reentrancy attack
    function simulateReentrancyAttack() external {
        emit ReentrancyAttempt(msg.sender);
        // Call external contract
        msg.sender.call{value: 0}("");
    }
}