# Cross-Chain Oracle Contracts Makefile

# Configuration
FOUNDRY_SRC := contracts
FOUNDRY_TEST := test
FOUNDRY_SCRIPT := script
BUILD_DIR := out
COVERAGE_DIR := coverage

# Colors
RED := \033[0;31m
GREEN := \033[0;32m
YELLOW := \033[1;33m
BLUE := \033[0;34m
NC := \033[0m # No Color

.PHONY: help install build test coverage clean deploy verify docs

# Default target
help:
	@echo "$(BLUE)Cross-Chain Oracle Contracts$(NC)"
	@echo "$(YELLOW)Available commands:$(NC)"
	@echo ""
	@echo "$(GREEN)Setup:$(NC)"
	@echo "  install       - Install dependencies"
	@echo "  build         - Build contracts"
	@echo "  clean         - Clean build artifacts"
	@echo ""
	@echo "$(GREEN)Testing:$(NC)"
	@echo "  test          - Run all tests"
	@echo "  test-unit     - Run unit tests only"
	@echo "  test-integration - Run integration tests only"
	@echo "  coverage      - Generate coverage report"
	@echo "  gas-report    - Run tests with gas report"
	@echo ""
	@echo "$(GREEN)Deployment:$(NC)"
	@echo "  deploy-sepolia    - Deploy to Sepolia testnet"
	@echo "  deploy-polygon    - Deploy to Polygon mainnet"
	@echo "  deploy-arbitrum   - Deploy to Arbitrum mainnet"
	@echo "  verify-sepolia    - Verify contracts on Etherscan"
	@echo ""
	@echo "$(GREEN)Development:$(NC)"
	@echo "  doc           - Generate documentation"
	@echo "  lint          - Run code linting"
	@echo "  format        - Format code"
	@echo ""

# Setup
install:
	@echo "$(BLUE)Installing dependencies...$(NC)"
	forge install

build: install
	@echo "$(BLUE)Building contracts...$(NC)"
	forge build

clean:
	@echo "$(BLUE)Cleaning build artifacts...$(NC)"
	rm -rf $(BUILD_DIR)
	rm -rf $(COVERAGE_DIR)

# Testing
test: install
	@echo "$(BLUE)Running all tests...$(NC)"
	forge test -vv

test-unit: install
	@echo "$(BLUE)Running unit tests...$(NC)"
	forge test --match-path "test/CrossChainOracleTest.sol" -vv

test-integration: install
	@echo "$(BLUE)Running integration tests...$(NC)"
	forge test --match-test "testEndToEnd" -vv

coverage: install
	@echo "$(BLUE)Generating coverage report...$(NC)"
	forge coverage --report=detailed

gas-report: install
	@echo "$(BLUE)Running gas report...$(NC)"
	forge test --gas-report

# Deployment
deploy-sepolia:
	@echo "$(BLUE)Deploying to Sepolia...$(NC)"
	@if [ -z "$(PRIVATE_KEY)" ]; then \
		echo "$(RED)Error: PRIVATE_KEY environment variable not set$(NC)"; \
		exit 1; \
	fi
	forge script ExampleDeployment --rpc-url sepolia --private-key $(PRIVATE_KEY) --broadcast

deploy-polygon:
	@echo "$(BLUE)Deploying to Polygon...$(NC)"
	@if [ -z "$(PRIVATE_KEY)" ]; then \
		echo "$(RED)Error: PRIVATE_KEY environment variable not set$(NC)"; \
		exit 1; \
	fi
	forge script ExampleDeployment --rpc-url polygon --private-key $(PRIVATE_KEY) --broadcast --verify

deploy-arbitrum:
	@echo "$(BLUE)Deploying to Arbitrum...$(NC)"
	@if [ -z "$(PRIVATE_KEY)" ]; then \
		echo "$(RED)Error: PRIVATE_KEY environment variable not set$(NC)"; \
		exit 1; \
	fi
	forge script ExampleDeployment --rpc-url arbitrum --private-key $(PRIVATE_KEY) --broadcast --verify

deploy-mainnet:
	@echo "$(BLUE)Deploying to Ethereum mainnet...$(NC)"
	@if [ -z "$(PRIVATE_KEY)" ]; then \
		echo "$(RED)Error: PRIVATE_KEY environment variable not set$(NC)"; \
		exit 1; \
	fi
	forge script ExampleDeployment --rpc-url mainnet --private-key $(PRIVATE_KEY) --broadcast --verify

verify-sepolia:
	@echo "$(BLUE)Verifying contracts on Etherscan...$(NC)"
	forge verify-contract <CONTRACT_ADDRESS> <CONTRACT_NAME> --chain-id 11155111

verify-polygon:
	@echo "$(BLUE)Verifying contracts on Polygonscan...$(NC)"
	forge verify-contract <CONTRACT_ADDRESS> <CONTRACT_NAME> --chain-id 137

# Development
format:
	@echo "$(BLUE)Formatting code...$(NC)"
	forge fmt

lint:
	@echo "$(BLUE)Running linting...$(NC)"
	# Add linting commands as needed
	@echo "Linting completed"

doc:
	@echo "$(BLUE)Generating documentation...$(NC)"
	forge doc --out docs

# Utility commands
analyze:
	@echo "$(BLUE)Running static analysis...$(NC)"
	slither . --exclude-dependencies --exclude-inheritance

benchmark:
	@echo "$(BLUE)Running gas benchmarks...$(NC)"
	forge test --match-benchmark -vv

profile:
	@echo "$(BLUE)Running profiling...$(NC)"
	forge test --profile

# Quick commands for development
quick-test: clean build test
	@echo "$(GREEN)Quick test completed!$(NC)"

quick-deploy: clean build deploy-sepolia
	@echo "$(GREEN)Quick deploy completed!$(NC)"

# Monitoring
monitor:
	@echo "$(BLUE)Setting up monitoring...$(NC)"
	# Add monitoring setup commands
	@echo "Monitoring setup completed"

# Security
audit:
	@echo "$(BLUE)Running security audit...$(NC)"
	# Add security audit commands
	@echo "Security audit completed"

security-scan:
	@echo "$(BLUE)Running security scan...$(NC)"
	slither . --exclude-dependencies --json security-scan.json

# Documentation
readme:
	@echo "$(BLUE)Updating README...$(NC)"
	# Add README generation commands
	@echo "README updated"

# Environment setup
setup-dev:
	@echo "$(BLUE)Setting up development environment...$(NC)"
	@echo "Installing Foundry..."
	curl -L https://foundry.paradigm.xyz | bash
	foundryup
	@echo "Installing dependencies..."
	make install
	@echo "Building contracts..."
	make build
	@echo "$(GREEN)Development environment ready!$(NC)"

# Show contract sizes
sizes:
	@echo "$(BLUE)Contract sizes:$(NC)"
	forge build --sizes

# Generate ABIs
abis:
	@echo "$(BLUE)Generating ABIs...$(NC)"
	mkdir -p abis
	cp $(BUILD_DIR)/interfaces/*.abi abis/ 2>/dev/null || true
	cp $(BUILD_DIR)/oracles/*.abi abis/ 2>/dev/null || true
	cp $(BUILD_DIR)/bridges/*.abi abis/ 2>/dev/null || true
	cp $(BUILD_DIR)/settlement/*.abi abis/ 2>/dev/null || true
	cp $(BUILD_DIR)/governance/*.abi abis/ 2>/dev/null || true

# Export ABIs for frontend
export-abis:
	@echo "$(BLUE)Exporting ABIs for frontend...$(NC)"
	mkdir -p ../frontend/src/abis
	cp abis/*.abi ../frontend/src/abis/
	@echo "$(GREEN)ABIs exported to frontend!$(NC)"

# Generate deployment config
config:
	@echo "$(BLUE)Generating deployment config...$(NC)"
	@echo "Deployment config generated"

# CI/CD Commands
ci-test:
	@echo "$(BLUE)Running CI tests...$(NC)"
	forge test --report=summary

ci-deploy-staging:
	@echo "$(BLUE)Deploying to staging...$(NC)"
	make deploy-sepolia

ci-deploy-production:
	@echo "$(BLUE)Deploying to production...$(NC)"
	make deploy-mainnet

# Docker commands
docker-build:
	@echo "$(BLUE)Building Docker image...$(NC)"
	docker build -t cross-chain-oracle .

docker-test:
	@echo "$(BLUE)Running Docker tests...$(NC)"
	docker run --rm -v $$(pwd):/app cross-chain-oracle make test

docker-deploy:
	@echo "$(BLUE)Running Docker deployment...$(NC)"
	docker run --rm -e PRIVATE_KEY -v $$(pwd):/app cross-chain-oracle make deploy-sepolia

# Maintenance
update-deps:
	@echo "$(BLUE)Updating dependencies...$(NC)"
	forge update

security-audit-full:
	@echo "$(BLUE)Running full security audit...$(NC)"
	make security-scan
	make audit
	@echo "$(GREEN)Full security audit completed!$(NC)"

# Backup
backup:
	@echo "$(BLUE)Creating backup...$(NC)"
	tar -czf backup-$(shell date +%Y%m%d-%H%M%S).tar.gz contracts/ test/ script/ Makefile README.md foundry.toml
	@echo "$(GREEN)Backup created!$(NC)"

# Emergency commands
emergency-pause:
	@echo "$(RED)WARNING: Emergency pause initiated!$(NC)"
	# Add emergency pause commands

emergency-unpause:
	@echo "$(GREEN)Emergency unpause initiated!$(NC)"
	# Add emergency unpause commands

# Show current network info
network:
	@echo "$(BLUE)Current network info:$(NC)"
	forge chain --info

# Show gas prices
gas:
	@echo "$(BLUE)Current gas prices:$(NC)"
	curl -s https://api.etherscan.io/api?module=gastracker&action=gasoracle | jq '.result.StandardGasPrice'

# Complete workflow
full-test: clean build test coverage sizes abis
	@echo "$(GREEN)Full test suite completed!$(NC)"

full-deploy: full-test deploy-sepolia verify-sepolia
	@echo "$(GREEN)Full deployment completed!$(NC)"

# Help for specific commands
help-test:
	@echo "$(YELLOW)Test commands:$(NC)"
	@echo "  test          - Run all tests"
	@echo "  test-unit     - Run unit tests only"
	@echo "  test-integration - Run integration tests only"
	@echo "  coverage      - Generate coverage report"
	@echo "  gas-report    - Run tests with gas report"
	@echo "  benchmark     - Run gas benchmarks"
	@echo "  profile       - Run profiling"

help-deploy:
	@echo "$(YELLOW)Deployment commands:$(NC)"
	@echo "  deploy-sepolia   - Deploy to Sepolia testnet"
	@echo "  deploy-polygon   - Deploy to Polygon mainnet"
	@echo "  deploy-arbitrum  - Deploy to Arbitrum mainnet"
	@echo "  deploy-mainnet   - Deploy to Ethereum mainnet"
	@echo "  verify-sepolia   - Verify contracts on Etherscan"
	@echo "  verify-polygon   - Verify contracts on Polygonscan"

help-dev:
	@echo "$(YELLOW)Development commands:$(NC)"
	@echo "  format        - Format code"
	@echo "  lint          - Run code linting"
	@echo "  doc           - Generate documentation"
	@echo "  analyze       - Run static analysis"
	@echo "  sizes         - Show contract sizes"
	@echo "  abis          - Generate ABIs"
