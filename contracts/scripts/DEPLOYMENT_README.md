# SOVR Token Economics Deployment Scripts

This directory contains comprehensive deployment scripts for the SOVR token economics smart contracts suite.

## Scripts Overview

### 1. `deploySovrTokenEconomics.ts` - Main Deployment Script

The primary deployment script that deploys the complete SOVR token economics stack:

**Contracts Deployed:**
- **Governance Contracts:**
  - `TimeLock` - Fixed timelock with operation mapping
  - `SecureMultisigWallet` - Multi-signature wallet with threshold validation
  
- **Core Token Economics:**
  - `SOVRToken` - ERC-20 compliant token with burn mechanisms and compliance features
  - `ComplianceValidator` - Real-time Travel Rule and AML validation
  - `SettlementOrchestrator` - Event-driven settlement with state machine
  - `TrustFiduciary` - Escrow, conditional releases, and fee distribution
  - `TreasuryManager` - Treasury operations with governance controls
  
- **Upgradeable Components:**
  - `UUPSProxy` - Universal Upgradeable Proxy Standard implementation

**Key Features:**
- Comprehensive role-based access control initialization
- Cross-contract configuration and dependencies setup
- Parameter configuration (tokenomics, governance thresholds, etc.)
- Initial token distribution to treasury
- Deployment verification and testing
- JSON deployment artifacts generation

**Usage:**
```bash
# Deploy to local Hardhat network
npx hardhat run scripts/deploySovrTokenEconomics.ts

# Deploy to testnet (configure network in hardhat.config.ts first)
npx hardhat run scripts/deploySovrTokenEconomics.ts --network sepolia

# Deploy to mainnet (use with caution!)
npx hardhat run scripts/deploySovrTokenEconomics.ts --network mainnet
```

### 2. `verifySovrContracts.ts` - Contract Verification Helper

Automatically generates Etherscan verification commands for all deployed contracts.

**Features:**
- Reads deployment artifacts from `deployments/` directory
- Generates individual verification commands for each contract
- Creates batch verification script for Linux/Mac
- Provides Etherscan links for manual verification status checking
- Includes verification tips and troubleshooting guidance

**Usage:**
```bash
# Generate verification commands for local deployment
npx hardhat run scripts/verifySovrContracts.ts

# Generate verification commands for testnet
npx hardhat run scripts/verifySovrContracts.ts --network sepolia

# Run batch verification (after making script executable)
chmod +x verify-mainnet.sh && ./verify-mainnet.sh
```

### 3. `testDeployment.ts` - Deployment Testing Script

Comprehensive test suite that verifies all deployed contracts are functioning correctly.

**Test Coverage:**
- **SOVR Token Tests:**
  - Basic token functionality (name, symbol, decimals)
  - Supply and cap verification
  - Role-based access control
  - Treasury, trust, and settlement contract references
  - Token transfers
  
- **Compliance Validator Tests:**
  - Travel Rule threshold configuration
  - Emergency pause functionality
  - Interface support verification
  
- **Treasury Manager Tests:**
  - Token address references
  - Role assignments
  - Withdrawal limits
  - Budget allocation functionality
  
- **Trust Fiduciary Tests:**
  - Token integration
  - Fee and escrow configuration
  - Role-based access control
  
- **Settlement Orchestrator Tests:**
  - Token integration
  - Settlement timeout configuration
  - Role assignments
  
- **Governance Tests:**
  - TimeLock configuration
  - Multi-signature wallet setup
  - UUPS Proxy implementation
  
- **Integration Tests:**
  - Cross-contract references
  - Minting and burning operations
  - End-to-end workflows

**Usage:**
```bash
# Run deployment tests
npx hardhat run scripts/testDeployment.ts

# Run tests against specific network
npx hardhat run scripts/testDeployment.ts --network sepolia
```

## Deployment Process

### Phase 1: Pre-Deployment Setup

1. **Configure Network:**
   ```typescript
   // hardhat.config.ts
   networks: {
     hardhat: { chainId: 1337 },
     sepolia: {
       url: process.env.SEPOLIA_RPC_URL || "",
       accounts: process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : []
     }
   }
   ```

2. **Set Environment Variables:**
   ```bash
   export SEPOLIA_RPC_URL="https://sepolia.infura.io/v3/YOUR_PROJECT_ID"
   export PRIVATE_KEY="0xYOUR_PRIVATE_KEY"
   export ETHERSCAN_API_KEY="YOUR_ETHERSCAN_API_KEY"
   ```

3. **Install Dependencies:**
   ```bash
   npm install
   ```

### Phase 2: Deployment Execution

1. **Run Main Deployment:**
   ```bash
   npx hardhat run scripts/deploySovrTokenEconomics.ts --network sepolia
   ```

2. **Verify Contracts:**
   ```bash
   npx hardhat run scripts/verifySovrContracts.ts --network sepolia
   ```

3. **Test Deployment:**
   ```bash
   npx hardhat run scripts/testDeployment.ts --network sepolia
   ```

### Phase 3: Post-Deployment

The deployment scripts automatically:

- Generate deployment artifacts in `deployments/` directory
- Update `deployments/latest.json` with current deployment info
- Provide verification commands
- Display deployment summary with contract addresses
- Show role assignments and key parameters

## Configuration Parameters

### Token Economics

```typescript
INITIAL_SUPPLY: ethers.utils.parseEther("1000000000"), // 1 billion SOVR
SUPPLY_CAP: ethers.utils.parseEther("2000000000"),     // 2 billion max supply
EPOCH_DURATION: 7 * 24 * 60 * 60,                      // 7 days
BURN_BUDGET_PER_EPOCH: ethers.utils.parseEther("10000000"), // 10M SOVR per epoch
```

### Governance

```typescript
TIMELOCK_DELAY: 24 * 60 * 60,           // 24 hours
MULTISIG_THRESHOLD: 2,                  // 2 of 3 signatures required
```

### Compliance

```typescript
TRAVEL_RULE_THRESHOLD_USD: 3000,        // $3,000 USD threshold
```

### Treasury & Trust

```typescript
WITHDRAWAL_LIMIT: ethers.utils.parseEther("1000000"),    // 1M SOVR
BUDGET_ALLOCATION_RATIO: ethers.BigNumber.from(5000),    // 50%
ESCROW_DURATION: 30 * 24 * 60 * 60,                      // 30 days
MIN_TRUST_AMOUNT: ethers.utils.parseEther("1000"),       // 1K SOVR
FEE_BASIS_POINTS: 100,                                  // 1%
```

### Settlement

```typescript
SETTLEMENT_TIMEOUT: 3600,                // 1 hour
MAX_CONCURRENT_SETTLEMENTS: 100,         // 100 concurrent settlements
```

## Security Considerations

### Role-Based Access Control

The deployment script assigns the following roles:

- **DEFAULT_ADMIN_ROLE:** Deployer address
- **MINTER_ROLE:** Deployer and Owner1
- **BURNER_ROLE:** Deployer and Owner1
- **COMPLIANCE_ROLE:** Compliance Officer
- **TREASURY_ROLE:** Treasury address
- **SETTLER_ROLE:** Owner1 and Owner2
- **TRUST_ADMIN_ROLE:** Admin address
- **PAUSER_ROLE:** Deployer, Owner1, Owner2

### Emergency Controls

All critical contracts include:
- **Emergency Pause:** Can halt all operations
- **Multi-Signature Governance:** Threshold-based approvals
- **Time Locks:** Delayed execution for critical operations
- **Role Restrictions:** Granular permission system

### Upgrade Path

- **UUPS Proxy:** Allows contract upgrades through governance
- **Version Control:** Track implementation versions
- **Timelocked Upgrades:** Changes require waiting period

## Troubleshooting

### Common Issues

1. **Deployment Fails with "Insufficient Funds":**
   ```bash
   # Check account balance
   npx hardhat console --network sepolia
   > ethers.getSigners()
   > (await ethers.getSigners())[0].getBalance()
   ```
   Ensure your deployment account has sufficient ETH for gas fees.

2. **Contract Verification Fails:**
   - Wait a few minutes for deployment confirmation
   - Verify constructor arguments match exactly
   - Check Etherscan API key configuration

3. **Tests Fail with "AccessControl" Errors:**
   - Verify all role assignments completed successfully
   - Check that deployer has necessary permissions
   - Ensure cross-contract references are set correctly

4. **Cross-Contract References Broken:**
   - Re-run deployment script to regenerate references
   - Check that all contracts deployed successfully
   - Verify constructor arguments are correct

### Debug Commands

```bash
# Check contract deployment status
npx hardhat run scripts/testDeployment.ts --network sepolia

# View contract on Etherscan
open https://sepolia.etherscan.io/address/{CONTRACT_ADDRESS}

# Check gas usage
npx hardhat run scripts/deploySovrTokenEconomics.ts --network sepolia | grep "Gas Used"

# Verify implementation
npx hardhat console --network sepolia
> const proxy = await ethers.getContractAt("UUPSProxy", "PROXY_ADDRESS")
> await proxy.getImplementation()
```

## Deployment Artifacts

The deployment process generates:

### JSON Deployment Files

- `deployments/latest.json` - Current deployment information
- `deployments/{network}-{chainId}-{timestamp}.json` - Timestamped deployments

### Deployment Information Includes

- Contract addresses and constructor arguments
- Role assignments and permissions
- Configuration parameters
- Transaction hashes
- Network and deployment metadata

### Verification Scripts

- `verify-{network}.sh` - Batch verification script
- Individual verification commands for each contract

## Network Support

### Local Development

```bash
# Start local Hardhat network
npx hardhat node

# Deploy to local network
npx hardhat run scripts/deploySovrTokenEconomics.ts
```

### Testnet Deployment

```bash
# Configure in hardhat.config.ts
networks: {
  sepolia: {
    url: process.env.SEPOLIA_RPC_URL,
    accounts: [process.env.PRIVATE_KEY]
  }
}

# Deploy
npx hardhat run scripts/deploySovrTokenEconomics.ts --network sepolia
```

### Mainnet Deployment

```bash
# CAUTION: Mainnet deployment costs real ETH
# Ensure all tests pass on testnet first

networks: {
  mainnet: {
    url: process.env.MAINNET_RPC_URL,
    accounts: [process.env.PRIVATE_KEY]
  }
}

# Deploy (USE WITH EXTREME CAUTION!)
npx hardhat run scripts/deploySovrTokenEconomics.ts --network mainnet
```

## Best Practices

### Before Deployment

1. **Test Thoroughly:** Run all tests on local network first
2. **Review Parameters:** Ensure all configuration values are correct
3. **Check Gas Estimates:** Estimate total deployment cost
4. **Backup Private Keys:** Secure deployment account keys
5. **Monitor Network Congestion:** Deploy during low-gas periods

### During Deployment

1. **Monitor Transactions:** Watch for failed deployments
2. **Verify Each Step:** Ensure deployment phases complete successfully
3. **Record Addresses:** Save all contract addresses securely
4. **Check Gas Usage:** Monitor actual vs. estimated gas costs

### After Deployment

1. **Verify Contracts:** Submit all contracts for Etherscan verification
2. **Test Functions:** Run comprehensive test suite
3. **Update Documentation:** Record all deployment details
4. **Set Up Monitoring:** Configure alerts and monitoring
5. **Establish Governance:** Implement governance procedures

## Support and Maintenance

### Ongoing Operations

- **Regular Testing:** Periodically re-run testDeployment.ts
- **Monitor Upgrades:** Track UUPS proxy implementation versions
- **Role Management:** Review and update role assignments as needed
- **Parameter Updates:** Adjust configuration parameters through governance

### Emergency Procedures

1. **Emergency Pause:** Use pause functions to halt operations
2. **Timelock Actions:** Submit emergency actions through TimeLock
3. **Multi-Sig Approvals:** Coordinate critical actions through multisig
4. **Rollback Plans:** Have upgrade rollback procedures ready

This deployment suite provides a production-ready, secure, and maintainable deployment process for the SOVR token economics platform.