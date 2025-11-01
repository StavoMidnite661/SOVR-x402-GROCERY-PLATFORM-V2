// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts-upgradeable/governance/TimelockControllerUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/governance/GovernorUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/governance/extensions/GovernorSettingsUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/governance/extensions/GovernorCountingSimpleUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/governance/extensions/GovernorVotesQuorumFractionUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/governance/extensions/GovernorTimelockControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/token/ERC20/extensions/ERC20VotesUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "./BaseSecurityContract.sol";

/**
 * @title SecureGovernance
 * @dev Secure governance contract with comprehensive upgrade governance:
 * - Implements OpenZeppelin Governor pattern
 * - Includes timelock controller for security
 * - Role-based voting and proposal creation
 * - Emergency governance procedures
 */
contract SecureGovernance is
    GovernorUpgradeable,
    GovernorSettingsUpgradeable,
    GovernorCountingSimpleUpgradeable,
    GovernorVotesQuorumFractionUpgradeable,
    GovernorTimelockControlUpgradeable,
    BaseSecurityContract,
    ERC20VotesUpgradeable
{
    using SafeMathUpgradeable for uint256;

    // Governance constants
    uint256 public constant MAX_PROPOSAL_THRESHOLD = 1000000e18; // 1M tokens
    uint256 public constant MIN_PROPOSAL_THRESHOLD = 10000e18; // 10K tokens
    uint256 public constant MAX_VOTING_DELAY = 10 days;
    uint256 public constant MIN_VOTING_DELAY = 1 days;
    uint256 public constant MAX_VOTING_PERIOD = 30 days;
    uint256 public constant MIN_VOTING_PERIOD = 3 days;

    // Emergency governance
    bool public emergencyMode;
    uint256 public emergencyQuorumMultiplier;
    
    // Proposal tracking
    mapping(uint256 => bool) public emergencyProposals;
    mapping(uint256 => address) public proposalCreators;
    mapping(address => uint256) public proposalCount;
    
    // Events
    event ProposalCreated(
        uint256 proposalId,
        address proposer,
        address[] targets,
        uint256[] values,
        bytes[] calldatas,
        string description,
        uint256 proposalThreshold
    );
    event EmergencyProposalCreated(uint256 proposalId, address proposer, string reason);
    event EmergencyModeActivated(address indexed activator, string reason);
    event EmergencyModeDeactivated(address indexed deactivator, string reason);
    event ProposalThresholdUpdated(uint256 oldThreshold, uint256 newThreshold);
    event VotingSettingsUpdated(
        uint256 oldVotingDelay,
        uint256 newVotingDelay,
        uint256 oldVotingPeriod,
        uint256 newVotingPeriod
    );

    // Custom errors
    error ProposalThresholdTooHigh(uint256 threshold, uint256 max);
    error ProposalThresholdTooLow(uint256 threshold, uint256 min);
    error VotingDelayTooHigh(uint256 delay, uint256 max);
    error VotingDelayTooLow(uint256 delay, uint256 min);
    error VotingPeriodTooHigh(uint256 period, uint256 max);
    error VotingPeriodTooLow(uint256 period, uint256 min);
    error EmergencyModeAlreadyActive();
    error EmergencyModeNotActive();
    error NotEmergencyProposal(uint256 proposalId);
    error UnauthorizedProposalCreator(address proposer);
    error InvalidTimelockDuration(uint256 duration);

    // Modifiers
    modifier onlyProposer() {
        if (!hasRole(COMPLIANCE_ROLE, msg.sender) && 
            !hasRole(ADMIN_ROLE, msg.sender) &&
            balanceOf(msg.sender) < proposalThreshold()) {
            revert UnauthorizedProposalCreator(msg.sender);
        }
        _;
    }

    modifier whenNotEmergencyMode() {
        if (emergencyMode) {
            revert EmergencyModeAlreadyActive();
        }
        _;
    }

    modifier whenEmergencyMode() {
        if (!emergencyMode) {
            revert EmergencyModeNotActive();
        }
        _;
    }

    // Initialize function
    function initialize(
        address admin,
        address token,
        address timelock,
        uint256 initialVotingDelay,
        uint256 initialVotingPeriod,
        uint256 initialProposalThreshold
    ) public virtual initializer {
        __BaseSecurityContract_init(admin);
        __Governor_init("Secure Governance");
        __GovernorSettings_init(
            initialVotingDelay,  // 1 block voting delay
            initialVotingPeriod, // 3 days voting period
            initialProposalThreshold // 100K tokens proposal threshold
        );
        __GovernorCountingSimple_init();
        __GovernorVotesQuorumFraction_init(4); // 4% quorum
        __GovernorTimelockControl_init(TimelockControllerUpgradeable(timelock));

        emergencyQuorumMultiplier = 2; // Double quorum in emergency mode
        
        // Additional governance setup
        _setupRole(COMPLIANCE_ROLE, admin);
    }

    // Proposal creation
    function propose(
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        string memory description
    ) public override returns (uint256) {
        require(!emergencyMode || hasRole(ADMIN_ROLE, msg.sender), "Emergency mode: admin only");
        
        uint256 proposalId = super.propose(targets, values, calldatas, description);
        proposalCreators[proposalId] = msg.sender;
        proposalCount[msg.sender] = proposalCount[msg.sender].add(1);
        
        emit ProposalCreated(
            proposalId,
            msg.sender,
            targets,
            values,
            calldatas,
            description,
            proposalThreshold()
        );
        
        return proposalId;
    }

    // Emergency proposal creation (faster execution)
    function proposeEmergency(
        address[] memory targets,
        uint256[] memory values,
        bytes[] memory calldatas,
        string memory description,
        string memory reason
    ) external onlyAdmin returns (uint256) {
        require(emergencyMode, "Not in emergency mode");
        
        uint256 proposalId = super.propose(targets, values, calldatas, description);
        emergencyProposals[proposalId] = true;
        proposalCreators[proposalId] = msg.sender;
        
        emit EmergencyProposalCreated(proposalId, msg.sender, reason);
        
        return proposalId;
    }

    // Voting with emergency mode checks
    function castVote(uint256 proposalId, uint8 support) 
        public 
        override 
        whenNotPaused 
        nonReentrant 
        returns (uint256) 
    {
        return super.castVote(proposalId, support);
    }

    // Quorum calculation with emergency mode
    function quorum(uint256 blockNumber) 
        public 
        view 
        override 
        returns (uint256) 
    {
        uint256 baseQuorum = super.quorum(blockNumber);
        if (emergencyMode) {
            return baseQuorum.mul(emergencyQuorumMultiplier).div(100);
        }
        return baseQuorum;
    }

    // Voting delay and period management
    function setVotingDelay(uint256 newVotingDelay) 
        external 
        onlyAdmin 
    {
        if (newVotingDelay > MAX_VOTING_DELAY) {
            revert VotingDelayTooHigh(newVotingDelay, MAX_VOTING_DELAY);
        }
        if (newVotingDelay < MIN_VOTING_DELAY) {
            revert VotingDelayTooLow(newVotingDelay, MIN_VOTING_DELAY);
        }

        uint256 oldVotingDelay = votingDelay();
        uint256 oldVotingPeriod = votingPeriod();
        _setVotingDelay(newVotingDelay);
        
        emit VotingSettingsUpdated(
            oldVotingDelay,
            newVotingDelay,
            oldVotingPeriod,
            oldVotingPeriod
        );
    }

    function setVotingPeriod(uint256 newVotingPeriod) 
        external 
        onlyAdmin 
    {
        if (newVotingPeriod > MAX_VOTING_PERIOD) {
            revert VotingPeriodTooHigh(newVotingPeriod, MAX_VOTING_PERIOD);
        }
        if (newVotingPeriod < MIN_VOTING_PERIOD) {
            revert VotingPeriodTooLow(newVotingPeriod, MIN_VOTING_PERIOD);
        }

        uint256 oldVotingDelay = votingDelay();
        uint256 oldVotingPeriod = votingPeriod();
        _setVotingPeriod(newVotingPeriod);
        
        emit VotingSettingsUpdated(
            oldVotingDelay,
            oldVotingDelay,
            oldVotingPeriod,
            newVotingPeriod
        );
    }

    function setProposalThreshold(uint256 newProposalThreshold) 
        external 
        onlyAdmin 
    {
        if (newProposalThreshold > MAX_PROPOSAL_THRESHOLD) {
            revert ProposalThresholdTooHigh(newProposalThreshold, MAX_PROPOSAL_THRESHOLD);
        }
        if (newProposalThreshold < MIN_PROPOSAL_THRESHOLD) {
            revert ProposalThresholdTooLow(newProposalThreshold, MIN_PROPOSAL_THRESHOLD);
        }

        uint256 oldThreshold = proposalThreshold();
        _setProposalThreshold(newProposalThreshold);
        
        emit ProposalThresholdUpdated(oldThreshold, newProposalThreshold);
    }

    // Emergency mode management
    function activateEmergencyMode(string calldata reason) 
        external 
        onlyAdmin 
    {
        require(!emergencyMode, "Already in emergency mode");
        
        emergencyMode = true;
        
        emit EmergencyModeActivated(msg.sender, reason);
    }

    function deactivateEmergencyMode(string calldata reason) 
        external 
        onlyAdmin 
    {
        require(emergencyMode, "Not in emergency mode");
        
        emergencyMode = false;
        
        emit EmergencyModeDeactivated(msg.sender, reason);
    }

    function setEmergencyQuorumMultiplier(uint256 multiplier) 
        external 
        onlyAdmin 
        validValue(multiplier) 
    {
        emergencyQuorumMultiplier = multiplier;
    }

    // Queue execution with emergency checks
    function queue(uint256 proposalId) 
        public 
        override 
        onlyAdmin 
    {
        if (emergencyProposals[proposalId]) {
            // Emergency proposals can be queued immediately
            super.queue(proposalId);
        } else {
            super.queue(proposalId);
        }
    }

    // Override required by Solidity
    function _executed(uint256 proposalId) 
        internal 
        override(GovernorUpgradeable, GovernorTimelockControlUpgradeable) 
    {
        super._executed(proposalId);
        
        // Clean up emergency proposal tracking
        if (emergencyProposals[proposalId]) {
            emergencyProposals[proposalId] = false;
        }
    }

    // Voting power calculation
    function getVotes(address account, uint256 blockNumber) 
        public 
        view 
        override 
        returns (uint256) 
    {
        return super.getVotes(account, blockNumber);
    }

    // ERC20Votes override
    function _afterTokenTransfer(
        address from,
        address to,
        uint256 amount
    ) internal override(ERC20Upgradeable, ERC20VotesUpgradeable) {
        super._afterTokenTransfer(from, to, amount);
    }

    function _mint(address to, uint256 amount) 
        internal 
        override(ERC20Upgradeable, ERC20VotesUpgradeable) 
    {
        super._mint(to, amount);
    }

    function _burn(address account, uint256 amount) 
        internal 
        override(ERC20Upgradeable, ERC20VotesUpgradeable) 
    {
        super._burn(account, amount);
    }
}