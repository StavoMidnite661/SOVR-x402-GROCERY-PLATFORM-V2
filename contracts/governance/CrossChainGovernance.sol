// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "../abstract/MultiSigBase.sol";
import "../interfaces/IBridge.sol";
import "../interfaces/IOracle.sol";
import "../interfaces/ISettlement.sol";

/**
 * @title CrossChainGovernance
 * @dev Comprehensive governance contract for cross-chain operations
 */
contract CrossChainGovernance is MultiSigBase {
    using SafeMath for uint256;
    
    // Contract references
    IBridge public bridgeContract;
    IOracle public oracleContract;
    ISettlement public settlementContract;
    
    // Governance parameters
    uint256 public constant EMERGENCY_ACTION_DELAY = 300; // 5 minutes
    uint256 public constant UPGRADE_DELAY = 604800; // 7 days
    uint256 public constant PARAMETER_CHANGE_DELAY = 86400; // 1 day
    
    // Risk management
    uint256 public maxBridgeAmount = 1000000 * 1e18; // 1M tokens
    uint256 public maxDailyVolume = 100000000 * 1e18; // 100M tokens
    uint256 public dailyVolume = 0;
    mapping(uint256 => uint256) public dailyVolumeHistory;
    uint256 public lastVolumeReset;
    
    // Security controls
    mapping(address => bool) public emergencyContacts;
    mapping(address => uint256) public lastEmergencyCall;
    bool public emergencyMode = false;
    
    // Circuit breakers
    mapping(string => uint256) public circuitBreakerThresholds;
    mapping(string => bool) public circuitBreakersTriggered;
    
    // Proposals
    struct GovernanceProposal {
        uint256 id;
        string proposalType;
        bytes32 targetContract;
        bytes data;
        uint256 deadline;
        uint256 forVotes;
        uint256 againstVotes;
        uint256 abstainVotes;
        address proposer;
        bool executed;
        bool cancelled;
        string metadata;
    }
    
    mapping(uint256 => GovernanceProposal) public proposals;
    mapping(uint256 => mapping(address => uint256)) public votes;
    mapping(uint256 => mapping(address => bool)) public hasVoted;
    uint256 public proposalCount;
    
    uint256 public constant VOTING_DELAY = 86400; // 1 day
    uint256 public constant VOTING_DURATION = 172800; // 2 days
    uint256 public constant EXECUTION_DELAY = 172800; // 2 days
    uint256 public constant QUORUM_THRESHOLD = 2000; // 20%
    
    // Events
    event ProposalCreated(
        uint256 indexed proposalId,
        address indexed proposer,
        string proposalType,
        string metadata
    );
    
    event VoteCast(
        uint256 indexed proposalId,
        address indexed voter,
        uint8 support,
        uint256 weight
    );
    
    event ProposalExecuted(
        uint256 indexed proposalId,
        address indexed executor
    );
    
    event CircuitBreakerAction(
        string indexed circuitBreaker,
        bool triggered,
        string reason
    );
    
    event EmergencyModeActivated(
        bool activated,
        string reason,
        address indexed activator
    );
    
    // Modifiers
    modifier onlyGovernance() {
        require(msg.sender == address(this), "Only governance contract");
        _;
    }
    
    modifier withinRiskLimits(uint256 _amount) {
        require(_amount <= maxBridgeAmount, "Exceeds max bridge amount");
        require(dailyVolume.add(_amount) <= maxDailyVolume, "Exceeds daily volume");
        _;
    }
    
    modifier validProposal(uint256 _id) {
        require(_id < proposalCount, "Invalid proposal");
        require(!proposals[_id].executed, "Proposal executed");
        require(!proposals[_id].cancelled, "Proposal cancelled");
        _;
    }
    
    modifier duringVotingPeriod(uint256 _id) {
        require(block.timestamp >= proposals[_id].deadline - VOTING_DURATION, "Voting not started");
        require(block.timestamp <= proposals[_id].deadline, "Voting ended");
        _;
    }
    
    constructor(
        address[] memory _owners,
        uint256 _requiredConfirmations,
        uint256 _maxDelay,
        address _bridge,
        address _oracle,
        address _settlement
    ) MultiSigBase(_owners, _requiredConfirmations, _maxDelay) {
        bridgeContract = IBridge(_bridge);
        oracleContract = IOracle(_oracle);
        settlementContract = ISettlement(_settlement);
        lastVolumeReset = block.timestamp;
        
        // Set default circuit breaker thresholds
        circuitBreakerThresholds["oracle_failure"] = 3;
        circuitBreakerThresholds["bridge_failure"] = 5;
        circuitBreakerThresholds["volume_spike"] = 200; // 200% increase
        circuitBreakerThresholds["price_deviation"] = 5000; // 50%
    }
    
    function createProposal(
        string memory _proposalType,
        address _target,
        bytes memory _data,
        string memory _metadata
    ) external onlyOwner returns (uint256) {
        require(_target != address(0), "Invalid target");
        
        uint256 proposalId = proposalCount++;
        uint256 deadline = block.timestamp + VOTING_DURATION;
        
        proposals[proposalId] = GovernanceProposal({
            id: proposalId,
            proposalType: _proposalType,
            targetContract: bytes32(uint256(uint160(_target))),
            data: _data,
            deadline: deadline,
            forVotes: 0,
            againstVotes: 0,
            abstainVotes: 0,
            proposer: msg.sender,
            executed: false,
            cancelled: false,
            metadata: _metadata
        });
        
        emit ProposalCreated(proposalId, msg.sender, _proposalType, _metadata);
        
        return proposalId;
    }
    
    function castVote(
        uint256 _proposalId,
        uint8 _support,
        uint256 _weight
    ) external onlyOwner duringVotingPeriod(_proposalId) validProposal(_proposalId) {
        require(!hasVoted[_proposalId][msg.sender], "Already voted");
        require(_support <= 2, "Invalid vote type"); // 0 = against, 1 = for, 2 = abstain
        
        hasVoted[_proposalId][msg.sender] = true;
        votes[_proposalId][msg.sender] = _weight;
        
        if (_support == 0) {
            proposals[_proposalId].againstVotes += _weight;
        } else if (_support == 1) {
            proposals[_proposalId].forVotes += _weight;
        } else {
            proposals[_proposalId].abstainVotes += _weight;
        }
        
        emit VoteCast(_proposalId, msg.sender, _support, _weight);
    }
    
    function executeProposal(uint256 _proposalId) 
        external 
        onlyOwner 
        validProposal(_proposalId) 
    {
        GovernanceProposal storage proposal = proposals[_proposalId];
        
        require(block.timestamp >= proposal.deadline, "Voting not ended");
        require(block.timestamp >= proposal.deadline + EXECUTION_DELAY, "Execution delay not met");
        
        uint256 totalVotes = proposal.forVotes + proposal.againstVotes + proposal.abstainVotes;
        require(totalVotes > 0, "No votes cast");
        
        // Check quorum
        uint256 quorum = (totalVotes * 10000) / owners.length;
        require(quorum >= QUORUM_THRESHOLD, "Quorum not reached");
        
        // Check if proposal passed
        require(proposal.forVotes > proposal.againstVotes, "Proposal not passed");
        
        proposal.executed = true;
        
        // Execute the proposal
        address target = address(uint160(uint256(proposal.targetContract)));
        (bool success, ) = target.call{value: 0}(proposal.data);
        require(success, "Execution failed");
        
        emit ProposalExecuted(_proposalId, msg.sender);
    }
    
    function cancelProposal(uint256 _proposalId) 
        external 
        onlyOwner 
        validProposal(_proposalId) 
    {
        proposals[_proposalId].cancelled = true;
    }
    
    function emergencyAction(
        string memory _actionType,
        address _target,
        bytes memory _data,
        string memory _reason
    ) external {
        require(emergencyContacts[msg.sender] || isOwner[msg.sender], "Not authorized");
        require(block.timestamp >= lastEmergencyCall[msg.sender] + EMERGENCY_ACTION_DELAY, 
                "Emergency action too recent");
        
        lastEmergencyCall[msg.sender] = block.timestamp;
        
        if (keccak256(bytes(_actionType)) == keccak256(bytes("pause_bridge"))) {
            // Pause bridge operations
            bridgeContract.cancelBridge(0); // This would need actual implementation
            emergencyMode = true;
        } else if (keccak256(bytes(_actionType)) == keccak256(bytes("circuit_breaker"))) {
            // Trigger circuit breaker
            triggerCircuitBreaker(_reason);
        } else if (_target != address(0) && _data.length > 0) {
            // Execute custom emergency action
            (bool success, ) = _target.call(_data);
            require(success, "Emergency action failed");
        }
        
        emit EmergencyModeActivated(true, _reason, msg.sender);
    }
    
    function checkAndUpdateVolume(uint256 _amount) external {
        require(msg.sender == address(bridgeContract), "Invalid caller");
        
        // Reset daily volume if needed
        if (block.timestamp >= lastVolumeReset + 86400) {
            dailyVolume = 0;
            lastVolumeReset = block.timestamp;
        }
        
        dailyVolume = dailyVolume.add(_amount);
    }
    
    function triggerCircuitBreaker(string memory _reason) internal {
        // Check if circuit breaker is already triggered
        require(!circuitBreakersTriggered["general"], "Circuit breaker already triggered");
        
        circuitBreakersTriggered["general"] = true;
        emergencyMode = true;
        
        // Pause all operations
        // This would involve pausing bridge and settlement contracts
        
        emit CircuitBreakerAction("general", true, _reason);
    }
    
    function resetCircuitBreaker(string memory _reason) external onlyOwner {
        circuitBreakersTriggered["general"] = false;
        emergencyMode = false;
        
        emit CircuitBreakerAction("general", false, _reason);
    }
    
    function checkRiskParameters(
        uint256 _amount,
        uint256 _chainId
    ) external returns (bool, string memory) {
        // Check daily volume
        if (dailyVolume.add(_amount) > maxDailyVolume) {
            return (false, "Daily volume exceeded");
        }
        
        // Check for unusual volume spikes
        uint256 previousDayVolume = dailyVolumeHistory[block.timestamp / 86400 - 1];
        if (previousDayVolume > 0) {
            uint256 volumeIncrease = ((dailyVolume.add(_amount) - previousDayVolume) * 10000) / previousDayVolume;
            if (volumeIncrease > circuitBreakerThresholds["volume_spike"]) {
                return (false, "Volume spike detected");
            }
        }
        
        return (true, "");
    }
    
    function updateMaxBridgeAmount(uint256 _newAmount) external onlyGovernance {
        require(_newAmount > 0, "Invalid amount");
        maxBridgeAmount = _newAmount;
    }
    
    function updateMaxDailyVolume(uint256 _newVolume) external onlyGovernance {
        require(_newVolume > 0, "Invalid volume");
        maxDailyVolume = _newVolume;
    }
    
    function setEmergencyContact(address _contact, bool _authorized) external onlyOwner {
        emergencyContacts[_contact] = _authorized;
    }
    
    function updateCircuitBreakerThreshold(
        string memory _circuitBreaker,
        uint256 _newThreshold
    ) external onlyGovernance {
        circuitBreakerThresholds[_circuitBreaker] = _newThreshold;
    }
    
    function setContractAddresses(
        address _bridge,
        address _oracle,
        address _settlement
    ) external onlyOwner {
        bridgeContract = IBridge(_bridge);
        oracleContract = IOracle(_oracle);
        settlementContract = ISettlement(_settlement);
    }
    
    // Upgrade mechanism
    function proposeUpgrade(
        address _newContract,
        bytes memory _data
    ) external onlyOwner returns (uint256) {
        return createProposal("upgrade", _newContract, _data, "Contract upgrade proposal");
    }
    
    function getProposal(uint256 _id) 
        external 
        view 
        returns (GovernanceProposal memory) 
    {
        return proposals[_id];
    }
    
    function getProposalStatus(uint256 _id) 
        external 
        view 
        returns (
            bool active,
            bool passed,
            uint256 votesFor,
            uint256 votesAgainst,
            uint256 abstainVotes,
            uint256 timeRemaining
        ) 
    {
        GovernanceProposal storage proposal = proposals[_id];
        
        active = !proposal.executed && !proposal.cancelled && 
                block.timestamp <= proposal.deadline;
        
        uint256 totalVotes = proposal.forVotes + proposal.againstVotes + proposal.abstainVotes;
        passed = totalVotes > 0 && proposal.forVotes > proposal.againstVotes &&
                totalVotes >= (owners.length * QUORUM_THRESHOLD) / 10000;
        
        votesFor = proposal.forVotes;
        votesAgainst = proposal.againstVotes;
        abstainVotes = proposal.abstainVotes;
        timeRemaining = block.timestamp < proposal.deadline ? proposal.deadline - block.timestamp : 0;
    }
    
    function getVotingPower(address _voter) external view returns (uint256) {
        // Simple implementation - each owner has equal voting power
        return isOwner[_voter] ? 1 : 0;
    }
    
    function emergencyWithdraw() external onlyOwner {
        // Emergency withdrawal function for trapped funds
        payable(msg.sender).transfer(address(this).balance);
    }
    
    receive() external payable {}
}
