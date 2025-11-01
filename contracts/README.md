# SOVR Token Economics Smart Contracts

A comprehensive smart contract system for the SOVR Financial Platform implementing ERC-20 token economics with compliance features, cross-chain settlement, and treasury management.

This repository contains a complete smart contract stack designed for production use in regulated financial environments, featuring enterprise-grade security patterns and compliance-by-design architecture.

## 🏗️ Contract Architecture

This implementation provides a complete token economics system with the following components:

### Core Token Economics Contracts

#### 1. SOVRToken.sol
**ERC-20 compliant token with burn mechanisms and compliance features**
- ✅ Role-based access control (MINTER, BURNER, PAUSER, COMPLIANCE)
- ✅ Burn mechanisms with epoch-based budgets and supply caps
- ✅ Idempotent transfers with unique keys and compliance hooks
- ✅ Batch operations for minting and burning
- ✅ Pausability and emergency controls
- ✅ Event-driven compliance validation

#### 2. ComplianceValidator.sol
**Real-time Travel Rule and AML compliance validation**
- ✅ Travel Rule validation (USD 3,000+ threshold)
- ✅ Sanctions screening with flags and watchlists
- ✅ AML/KYC risk scoring (0-255 scale)
- ✅ Market abuse pattern detection
- ✅ Custody whitelist management
- ✅ Signed attestation support

#### 3. SettlementOrchestrator.sol
**Event-driven settlement workflows with compliance gates**
- ✅ State machine: Initiated → Gate Checks → Proof Verified → Settled/Reverted
- ✅ Idempotency keys for duplicate prevention
- ✅ Cross-chain proof verification
- ✅ Circuit breaker mechanisms
- ✅ Settlement limits and rate controls

#### 4. TrustFiduciary.sol
**Escrow and fee distribution management**
- ✅ Escrow management with conditional release
- ✅ Fee distribution with percentage and fixed amounts
- ✅ Treasury deposit/withdrawal controls
- ✅ Emergency withdrawal with time delays
- ✅ Circuit breaker protection

#### 5. TreasuryManager.sol
**Advanced treasury management with investment capabilities**
- ✅ Investment portfolio management
- ✅ Rebalancing capabilities
- ✅ Risk-based allocation limits
- ✅ Emergency transfer mechanisms
- ✅ Performance tracking and reporting

### Governance and Infrastructure Contracts

#### 6. TimeLock.sol
**Deterministic operation registry with exactly-once execution**
- ✅ Proper operation storage using mapping
- ✅ Exactly-once execution semantics with state machine
- ✅ Parameter hash validation to prevent operation drift
- ✅ Comprehensive reentrancy guards and access control
- ✅ Grace period handling and expiration management

#### 7. SecureMultisigWallet.sol
**Owner uniqueness validation and threshold enforcement**
- ✅ Fixed constructor with proper owner uniqueness validation
- ✅ Prevention of duplicate and zero-address owners
- ✅ Configurable thresholds with minimum/maximum bounds
- ✅ Daily spending limits and transaction value caps
- ✅ Comprehensive signature verification and batch operations

#### 8. UUPSProxy.sol
**Upgradeable proxy with storage layout protection**
- ✅ Fixed storage layout with explicit slot management
- ✅ Version-controlled upgrades with validation
- ✅ Upgrade cooldown periods to prevent rapid unauthorized changes
- ✅ Proper initialization guards and authorization

### Supporting Components

#### 9. BridgeAdapter.sol
**Cross-chain bridge integration (LayerZero/Wormhole/Axelar)**
- ✅ Multi-protocol bridge support
- ✅ Message passing and verification
- ✅ Cross-chain settlement coordination

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    Smart Contract Stack                      │
├─────────────────────────────────────────────────────────────┤
│  SecureMultiSigWallet  │  FixedTimeLock  │  SecureUUPSProxy │
│  - Owner Management    │  - Operation    │  - Upgradability │
│  - Transaction Exec    │    Management   │  - Storage Mgmt  │
│  - Signature Support   │  - Governance   │  - Version Ctrl  │
│  - Emergency Controls  │    Delays       │  - Emergency     │
└────────────────────────┴─────────────────┴──────────────────┘
```

### Core Components

#### FixedTimeLock.sol
- **Purpose**: Implements time-delayed governance for critical operations
- **Key Features**: Operation mapping, state machine, exactly-once execution
- **Security**: Reentrancy guards, access control, pausability

#### SecureUUPSProxy.sol
- **Purpose**: Upgradeable proxy with storage collision prevention
- **Key Features**: Fixed storage layout, version control, upgrade authorization
- **Security**: Admin management, cooldown periods, initialization guards

#### SecureMultiSigWallet.sol
- **Purpose**: Multi-signature wallet with proper owner validation
- **Key Features**: Owner uniqueness, configurable thresholds, signature aggregation
- **Security**: Role-based access, daily limits, emergency controls

## Key Features

### Security Features

- ✅ **Reentrancy Protection** - All state-changing functions use reentrancy guards
- ✅ **Access Control** - Role-based access with multi-signature requirements
- ✅ **Circuit Breakers** - Automatic failure detection and isolation
- ✅ **Emergency Controls** - Immediate response capabilities for critical issues
- ✅ **Upgrade Safety** - Timelocked upgrades with multi-sig approval

### Cross-Chain Features

- ✅ **LayerZero Integration** - Native LayerZero bridge support
- ✅ **Wormhole Integration** - Alternative Wormhole bridge option
- ✅ **Multi-Chain Support** - Ethereum, Polygon, Arbitrum, BSC
- ✅ **Message Passing** - Reliable cross-chain communication
- ✅ **Atomic Operations** - Guaranteed cross-chain consistency

### Oracle Features

- ✅ **Chainlink Integration** - Real-time price feeds
- ✅ **Tellor Integration** - Decentralized oracle network
- ✅ **Price Validation** - Deviation checks and health monitoring
- ✅ **Compliance Data** - KYC/AML integration support
- ✅ **Batch Operations** - Efficient multi-asset updates

## Contract Interfaces

### IBridge Interface

```solidity
interface IBridge {
    enum BridgeStatus { PENDING, IN_PROGRESS, COMPLETED, FAILED, CANCELLED }
    
    struct BridgeRequest {
        uint256 id;
        address from;
        address to;
        uint256 amount;
        uint256 chainId;
        bytes32 hashLock;
        bytes32 transactionHash;
        uint256 timestamp;
        BridgeStatus status;
        bytes payload;
    }
    
    function initiateBridge(address _to, uint256 _amount, uint256 _chainId, 
                           bytes32 _hashLock, bytes memory _payload) 
                           external returns (uint256);
    
    function completeBridge(uint256 _id, bytes32 _hashLock, 
                           bytes memory _signature) external;
    
    function cancelBridge(uint256 _id) external;
}
```

### IOracle Interface

```solidity
interface IOracle {
    enum OracleType { CHAINLINK, TELLOR, COMPOSITE }
    
    struct OracleData {
        uint256 value;
        uint256 timestamp;
        OracleType oracleType;
        bytes32 queryId;
        bool isValid;
    }
    
    function updateOracleData(bytes32 _queryId, OracleData memory _data) external;
    function isOracleHealthy(bytes32 _queryId) external view returns (bool);
    function triggerCircuitBreaker(OracleType _type, bytes32 _queryId, 
                                  string memory _reason) external;
}
```

### ISettlement Interface

```solidity
interface ISettlement {
    enum SettlementStatus { INITIATED, IN_PROGRESS, VALIDATION, FINALIZED, FAILED }
    
    function initiateSettlement(address _to, uint256 _amount, 
                              uint256[] memory _chainIds, bytes memory _metadata) 
                              external returns (uint256);
    
    function reportChainSettlement(uint256 _settlementId, uint256 _chainId, 
                                  bytes32 _transactionHash, uint256 _amount) external;
    
    function validateSettlement(uint256 _settlementId) external returns (ValidationResult memory);
    function finalizeSettlement(uint256 _settlementId) external;
}
```

## Deployment

### Prerequisites

```bash
# Install Foundry
curl -L https://foundry.paradigm.xyz | bash
foundryup

# Install dependencies
forge install
```

### Deploy to Testnet

```bash
# Deploy to Sepolia testnet
forge script script/Deploy.s.sol --rpc-url sepolia --private-key $PRIVATE_KEY --broadcast

# Deploy to Polygon Mumbai
forge script script/Deploy.s.sol --rpc-url polygon-mumbai --private-key $PRIVATE_KEY --broadcast
```

### Mainnet Deployment

```bash
# Deploy to Ethereum mainnet
forge script script/Deploy.s.sol --rpc-url mainnet --private-key $PRIVATE_KEY --broadcast --verify

# Deploy to Polygon mainnet
forge script script/Deploy.s.sol --rpc-url polygon --private-key $PRIVATE_KEY --broadcast --verify
```

## Usage Examples

### SOVR Token Operations

```solidity
// Mint tokens (requires MINTER role)
await sovrToken.mint(recipient, ethers.utils.parseEther("1000"), "Initial distribution");

// Burn tokens (requires BURNER role or self-burn)
await sovrToken.burn(ethers.utils.parseEther("500"), "Token burn event");

// Transfer with compliance checking
const idempotencyKey = ethers.utils.formatBytes32String("transfer-123");
await sovrToken.transferWithCompliance(
    recipient,
    ethers.utils.parseEther("100"),
    idempotencyKey,
    complianceData
);

// Batch operations
const recipients = [addr1, addr2, addr3];
const amounts = [1000, 2000, 3000].map(x => ethers.utils.parseEther(x.toString()));
await sovrToken.batchMint(recipients, amounts, "Monthly allocation");
```

### Compliance Validation

```solidity
// Check transfer compliance
const [status, reason] = await complianceValidator.checkTransfer(
    fromAddress,
    toAddress,
    ethers.utils.parseEther("5000"), // Above $3K threshold
    travelRuleData // Required for large transfers
);

// Set sanctions flags
await complianceValidator.setSanctionsFlag(address, 1); // 0x01 = sanctioned

// Set risk scores
await complianceValidator.setRiskScore(address, 150); // Medium risk
```

### Settlement Operations

```solidity
// Initiate cross-chain settlement
const settlementId = await settlementOrchestrator.initiateSettlement(
    ethers.utils.formatBytes32String("settle-123"),
    fromAddress,
    toAddress,
    ethers.utils.parseEther("1000"),
    137, // Polygon chain ID
    metadata
);

// Execute settlement with proof
await settlementOrchestrator.executeSettlement(
    settlementId,
    proofData,
    gateResults
);
```

### Escrow Management

```solidity
// Create escrow
const escrowId = ethers.utils.formatBytes32String("escrow-123");
await trustFiduciary.createEscrow(
    escrowId,
    payeeAddress,
    sovrToken.address,
    ethers.utils.parseEther("1000"),
    releaseTime, // 1 day from now
    conditionsHash,
    conditionsValidator,
    "Payment escrow"
);

// Release escrow when conditions are met
await trustFiduciary.releaseEscrow(
    escrowId,
    conditionsProof,
    "Conditions satisfied"
);

// Add fee recipient
await trustFiduciary.addFeeRecipient(
    0, // PLATFORM_FEE
    recipientAddress,
    5000, // 50%
    ethers.utils.parseEther("10")
);
```

### Treasury Management

```solidity
// Deposit to treasury
await treasuryManager.depositToTreasury(
    sovrToken.address,
    ethers.utils.parseEther("10000"),
    "Treasury funding"
);

// Queue treasury operation
const operationId = await treasuryManager.queueOperation(
    1, // WITHDRAWAL
    sovrToken.address,
    ethers.utils.parseEther("1000"),
    recipientAddress,
    "Strategic allocation"
);

// Make investment
const positionId = await treasuryManager.makeInvestment(
    assetAddress,
    ethers.utils.parseEther("5000"),
    500, // 5% target return
    200, // 2% max loss
    managerAddress
);
```

### Oracle Operations

```solidity
// Update oracle data
IOracle.OracleData memory data = IOracle.OracleData({
    value: 2000 * 1e8, // $2000 with 8 decimals
    timestamp: block.timestamp,
    oracleType: IOracle.OracleType.CHAINLINK,
    queryId: keccak256("ETH/USD"),
    isValid: true
});

oracle.updateOracleData(keccak256("ETH/USD"), data);
```

### Bridge Operations

```solidity
// Initiate cross-chain bridge
bytes32 hashLock = keccak256("secret_hash");
bytes memory payload = abi.encode("cross-chain data");

uint256 bridgeId = bridgeAdapter.initiateBridge(
    recipientAddress,
    ethers.utils.parseEther("1000"),
    137,  // Polygon chain ID
    hashLock,
    payload
);
```

### Governance Operations

```solidity
// Queue operation through TimeLock
const operationId = await timeLock.queueOperation(
    targetContract,
    encodedCallData,
    2 * 24 * 60 * 60 // 2 days delay
);

// Execute after delay
await timeLock.executeOperation(operationId);

// Multisig transaction
const txId = await multisig.proposeTransaction(
    targetContract,
    0, // ETH value
    encodedData,
    "Parameter update"
);

await multisig.confirmTransaction(txId, signature);
await multisig.executeTransaction(txId);
```

## Testing

### Install and Setup

```bash
# Install dependencies
npm install

# Compile contracts
npm run compile

# Run tests
npm test

# Run with coverage
npm run test:coverage
```

### Test Coverage

The comprehensive test suite covers:

#### 1. SOVRToken Tests
- ✅ Deployment and initialization
- ✅ Role-based access control (MINTER, BURNER, PAUSER, COMPLIANCE)
- ✅ Token minting and burning operations
- ✅ Transfer operations and compliance hooks
- ✅ Batch operations for efficiency
- ✅ Pausability and emergency controls
- ✅ Supply cap and burn budget management
- ✅ Epoch management and time-based operations

#### 2. ComplianceValidator Tests
- ✅ Travel Rule validation (USD 3,000+ threshold)
- ✅ Sanctions screening with flags and watchlists
- ✅ AML/KYC risk scoring (0-255 scale)
- ✅ Market abuse pattern detection
- ✅ Custody whitelist management
- ✅ Signed attestation handling
- ✅ Rule enabling/disabling
- ✅ Event logging and audit trails

#### 3. SettlementOrchestrator Tests
- ✅ Settlement initiation and workflow
- ✅ State machine transitions
- ✅ Idempotency key management
- ✅ Compliance gate integration
- ✅ Cross-chain proof verification
- ✅ Circuit breaker mechanisms
- ✅ Settlement limits and rate controls

#### 4. TrustFiduciary Tests
- ✅ Escrow creation and management
- ✅ Conditional release mechanisms
- ✅ Fee distribution logic
- ✅ Treasury operations
- ✅ Emergency withdrawal procedures
- ✅ Circuit breaker activation

#### 5. TreasuryManager Tests
- ✅ Treasury deposits and withdrawals
- ✅ Investment portfolio management
- ✅ Rebalancing operations
- ✅ Emergency transfer mechanisms
- ✅ Policy management
- ✅ Performance tracking

#### 6. Governance Tests
- ✅ TimeLock operation queuing and execution
- ✅ Multisig transaction management
- ✅ UUPS proxy upgrade mechanisms
- ✅ Access control and role management
- ✅ Emergency procedures

#### 7. Integration Tests
- ✅ End-to-end workflows
- ✅ Cross-contract interactions
- ✅ Compliance integration
- ✅ Cross-chain settlement
- ✅ Treasury operations

### Example Test Execution

```bash
# Run all tests
npm test

# Run specific test file
npm test -- --grep "SOVRToken"

# Run with detailed output
npm test -- --grep "SOVRToken" -v

# Run tests for specific contract
npm test test/SOVRToken.test.ts

# Run compliance tests
npm test test/ComplianceValidator.test.ts

# Run trust/fiduciary tests
npm test test/TrustFiduciary.test.ts

# Run coverage analysis
npm run test:coverage
```

## Security Considerations

### Multi-Signature Controls

- **Required Confirmations**: Minimum 3 out of 5 owners for critical operations
- **Time Delays**: 24-48 hour delays for parameter changes
- **Emergency Actions**: 5-minute delay for emergency responses
- **Veto Rights**: Any owner can cancel pending proposals

### Circuit Breaker Mechanisms

- **Oracle Failures**: Automatic detection and isolation
- **Volume Spikes**: 200% daily increase triggers circuit breaker
- **Price Deviations**: 50% deviation triggers circuit breaker
- **Bridge Failures**: 5 consecutive failures trigger circuit breaker

### Risk Management

- **Daily Volume Limits**: 100M tokens maximum daily volume
- **Bridge Amount Limits**: 1M tokens maximum per bridge
- **Chain Coverage**: Minimum 2 chain confirmations required
- **Validation Threshold**: 80% confidence required for settlements

## Monitoring and Alerts

### Key Metrics

1. **Oracle Health**
   - Data freshness and validity
   - Deviation from expected values
   - Circuit breaker status

2. **Bridge Operations**
   - Success/failure rates
   - Pending transactions
   - Volume by chain

3. **Settlement Status**
   - Active settlements
   - Validation progress
   - Completion rates

4. **Governance Activity**
   - Proposal counts and outcomes
   - Emergency actions
   - Parameter changes

### Alert Triggers

- Oracle health degradation
- Bridge failures or timeouts
- Settlement delays
- Governance attacks or anomalies
- Volume spikes or anomalies

## Upgrade Process

### Parameter Updates

1. **Proposal Creation**: Create governance proposal with new parameters
2. **Voting Period**: 48 hours for token holder voting
3. **Execution Delay**: 48 hours after proposal passes
4. **Implementation**: Execute parameter change

### Contract Upgrades

1. **Proposal Creation**: Create upgrade proposal with new contract address
2. **Voting Period**: 48 hours for multi-sig owner voting
3. **Execution Delay**: 7 days after proposal passes
4. **Migration**: Execute upgrade with data migration
5. **Verification**: Verify upgrade success and functionality

## Documentation

### Additional Resources

- [Architecture Documentation](./architecture/)
- [API Reference](./docs/api-reference.md)
- [Security Audit](./docs/security-audit.md)
- [Deployment Guide](./docs/deployment-guide.md)
- [Monitoring Guide](./docs/monitoring.md)

### Support

- **Technical Issues**: Create GitHub issue
- **Security Concerns**: security@example.com
- **General Questions**: docs@example.com

## License

MIT License - see [LICENSE](./LICENSE) file for details.

## Contributing

1. Fork the repository
2. Create feature branch
3. Implement changes with tests
4. Submit pull request with documentation

## Changelog

### v1.0.0 (2025-10-30)
- Initial release with core bridge and oracle functionality
- LayerZero and Wormhole integration
- Multi-chain settlement coordination
- Comprehensive governance system
- Full test suite and documentation
