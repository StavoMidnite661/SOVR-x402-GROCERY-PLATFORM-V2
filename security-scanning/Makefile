# Makefile for Security Scanning and Compliance Automation System

.PHONY: help install scan scan-all scan-sast scan-dast scan-container scan-dependency scan-secret scan-compliance scan-infrastructure report alert clean setup test test-config verify-tools update schedule docs

# Default target
.DEFAULT_GOAL := help

# Variables
ROOT_DIR := $(dir $(realpath $(firstword $(MAKEFILE_LIST))))
SCRIPTS_DIR := $(ROOT_DIR)/scripts
CONFIG_FILE := $(ROOT_DIR)/config/security-config.yaml
REPORTS_DIR := $(ROOT_DIR)/reports

# Colors for output
BLUE := \033[0;34m
GREEN := \033[0;32m
YELLOW := \033[1;33m
RED := \033[0;31m
NC := \033[0m # No Color

help: ## Show this help message
	@echo "$(BLUE)Security Scanning and Compliance Automation System$(NC)"
	@echo ""
	@echo "$(GREEN)Available targets:$(NC)"
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z_-]+:.*?## / {printf "  $(YELLOW)%-20s$(NC) %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo ""
	@echo "$(GREEN)Examples:$(NC)"
	@echo "  make scan          # Run all security scans"
	@echo "  make scan-sast     # Run SAST only"
	@echo "  make report        # Generate reports"
	@echo "  make setup         # Initial setup"

setup: ## Initial setup and installation
	@echo "$(BLUE)=== Initial Setup ===$(NC)"
	@chmod +x $(SCRIPTS_DIR)/*.sh
	@chmod +x $(SCRIPTS_DIR)/../.env
	@mkdir -p $(REPORTS_DIR)
	@mkdir -p $(ROOT_DIR)/tmp
	@mkdir -p $(ROOT_DIR)/logs
	@$(MAKE) verify-tools || true
	@echo "$(GREEN)Setup complete!$(NC)"
	@echo "$(YELLOW)Next steps:$(NC)"
	@echo "  1. Configure settings in $(CONFIG_FILE)"
	@echo "  2. Run 'make scan' to start scanning"
	@echo "  3. Run 'make schedule' to set up automation"

verify-tools: ## Verify required tools are installed
	@echo "$(BLUE)=== Verifying Tools ===$(NC)"
	@command -v sonar-scanner >/dev/null 2>&1 && echo "$(GREEN)✓$(NC) sonar-scanner" || echo "$(RED)✗$(NC) sonar-scanner (install: https://docs.sonarqube.org/latest/analysis/scan/sonarscanner/)"
	@command -v trivy >/dev/null 2>&1 && echo "$(GREEN)✓$(NC) trivy" || echo "$(RED)✗$(NC) trivy (install: https://aquasecurity.github.io/trivy/)"
	@command -v gitleaks >/dev/null 2>&1 && echo "$(GREEN)✓$(NC) gitleaks" || echo "$(RED)✗$(NC) gitleaks (install: https://github.com/zricethezav/gitleaks)"
	@command -v npm >/dev/null 2>&1 && echo "$(GREEN)✓$(NC) npm" || echo "$(RED)✗$(NC) npm"
	@command -v pip >/dev/null 2>&1 && echo "$(GREEN)✓$(NC) pip" || echo "$(RED)✗$(NC) pip"
	@command -v yq >/dev/null 2>&1 && echo "$(GREEN)✓$(NC) yq" || echo "$(YELLOW)⚠$(NC) yq (optional, install: https://github.com/mikefarah/yq)"
	@command -v jq >/dev/null 2>&1 && echo "$(GREEN)✓$(NC) jq" || echo "$(YELLOW)⚠$(NC) jq (install: https://stedolan.github.io/jq/)"

install: ## Install required tools (Ubuntu/Debian)
	@echo "$(BLUE)=== Installing Tools ===$(NC)"
	@echo "Installing system tools..."
	@sudo apt-get update
	@sudo apt-get install -y curl wget git jq yq
	@echo "Installing Node.js tools..."
	@npm install -g npm-audit
	@echo "Installing Python tools..."
	@pip install --user safety pip-audit detect-secrets inspec
	@echo "Installing security scanners..."
	@wget -qO - https://aquasecurity.github.io/trivy/KEY.gpg | sudo apt-key add -
	@sudo add-apt-repository 'deb https://aquasecurity.github.io/trivy/deb/debian stable main'
	@sudo apt-get update
	@sudo apt-get install trivy
	@wget -qO - https://github.com/gitleaks/gitleaks/releases/download/v8.16.2/gitleaks_8.16.2_linux_x64.tar.gz | tar -xz
	@sudo mv gitleaks /usr/local/bin/
	@rm -f gitleaks
	@$(MAKE) verify-tools

scan: scan-all ## Run all security scans

scan-all: scan-sast scan-dast scan-container scan-dependency scan-secret scan-infrastructure scan-compliance report ## Run complete security scan suite
	@echo "$(GREEN)=== All Scans Complete ===$(NC)"

scan-sast: ## Run SAST (Static Application Security Testing)
	@echo "$(BLUE)=== Running SAST Scan ===$(NC)"
	@$(SCRIPTS_DIR)/run-security-scan.sh sast

scan-dast: ## Run DAST (Dynamic Application Security Testing)
	@echo "$(BLUE)=== Running DAST Scan ===$(NC)"
	@$(SCRIPTS_DIR)/run-security-scan.sh dast

scan-container: ## Run container vulnerability scanning
	@echo "$(BLUE)=== Running Container Scan ===$(NC)"
	@$(SCRIPTS_DIR)/run-security-scan.sh container

scan-dependency: ## Run dependency vulnerability scanning
	@echo "$(BLUE)=== Running Dependency Scan ===$(NC)"
	@$(SCRIPTS_DIR)/run-security-scan.sh dependency

scan-secret: ## Run secret scanning
	@echo "$(BLUE)=== Running Secret Scan ===$(NC)"
	@$(SCRIPTS_DIR)/run-security-scan.sh secret

scan-infrastructure: ## Run infrastructure security scanning
	@echo "$(BLUE)=== Running Infrastructure Scan ===$(NC)"
	@$(SCRIPTS_DIR)/run-security-scan.sh infrastructure

scan-compliance: ## Run compliance automation checks
	@echo "$(BLUE)=== Running Compliance Scan ===$(NC)"
	@$(SCRIPTS_DIR)/run-security-scan.sh compliance

report: ## Generate comprehensive security reports
	@echo "$(BLUE)=== Generating Reports ===$(NC)"
	@$(SCRIPTS_DIR)/generate-reports.sh

alert: ## Send security alerts
	@echo "$(BLUE)=== Sending Alerts ===$(NC)"
	@$(SCRIPTS_DIR)/send-alerts.sh

remediate: ## Run vulnerability remediation workflows
	@echo "$(BLUE)=== Running Remediation Workflows ===$(NC)"
	@$(SCRIPTS_DIR)/remediation-workflow.sh

policy: ## Enforce security policies
	@echo "$(BLUE)=== Enforcing Security Policies ===$(NC)"
	@$(SCRIPTS_DIR)/run-security-scan.sh policy

test: test-config test-setup ## Run tests

test-config: ## Test configuration file validity
	@echo "$(BLUE)=== Testing Configuration ===$(NC)"
	@if command -v yq >/dev/null 2>&1; then \
		yq eval '.sast.sonarqube.enabled' $(CONFIG_FILE) > /dev/null && \
		echo "$(GREEN)✓$(NC) Configuration syntax valid" || \
		(echo "$(RED)✗$(NC) Configuration syntax invalid"; exit 1); \
	else \
		echo "$(YELLOW)⚠$(NC) yq not found, skipping config validation"; \
	fi

test-setup: ## Test if environment is properly set up
	@echo "$(BLUE)=== Testing Setup ===$(NC)"
	@test -x $(SCRIPTS_DIR)/run-security-scan.sh && echo "$(GREEN)✓$(NC) Scripts executable" || echo "$(RED)✗$(NC) Scripts not executable"
	@test -f $(CONFIG_FILE) && echo "$(GREEN)✓$(NC) Config file exists" || echo "$(RED)✗$(NC) Config file missing"
	@test -d $(REPORTS_DIR) && echo "$(GREEN)✓$(NC) Reports directory exists" || echo "$(RED)✗$(NC) Reports directory missing"
	@test -d $(ROOT_DIR)/config && echo "$(GREEN)✓$(NC) Config directory exists" || echo "$(RED)✗$(NC) Config directory missing"

schedule: ## Install cron-based automated scanning
	@echo "$(BLUE)=== Installing Cron Schedule ===$(NC)"
	@$(SCRIPTS_DIR)/scheduler.sh install

schedule-show: ## Show current cron schedule
	@echo "$(BLUE)=== Current Cron Schedule ===$(NC)"
	@$(SCRIPTS_DIR)/scheduler.sh show

schedule-verify: ## Verify cron installation
	@echo "$(BLUE)=== Verifying Cron ===$(NC)"
	@$(SCRIPTS_DIR)/scheduler.sh verify

schedule-remove: ## Remove cron schedule
	@echo "$(BLUE)=== Removing Cron Schedule ===$(NC)"
	@$(SCRIPTS_DIR)/scheduler.sh uninstall

clean: ## Clean up generated files and temporary data
	@echo "$(BLUE)=== Cleaning Up ===$(NC)"
	@rm -rf $(REPORTS_DIR)/*.json
	@rm -rf $(REPORTS_DIR)/*.html
	@rm -rf $(REPORTS_DIR)/*.pdf
	@rm -rf $(REPORTS_DIR)/*.csv
	@rm -rf $(ROOT_DIR)/tmp/*
	@rm -rf $(ROOT_DIR)/logs/*
	@rm -rf $(ROOT_DIR)/alerts/*
	@rm -rf $(ROOT_DIR)/workflows/*
	@find $(ROOT_DIR) -name "*.log" -type f -delete
	@echo "$(GREEN)Cleanup complete$(NC)"

clean-reports: ## Clean only report files
	@echo "$(BLUE)=== Cleaning Reports ===$(NC)"
	@rm -f $(REPORTS_DIR)/security-report.*
	@rm -f $(REPORTS_DIR)/*-report.json
	@echo "$(GREEN)Report files cleaned$(NC)"

update: ## Update security tools and configurations
	@echo "$(BLUE)=== Updating Security Tools ===$(NC)"
	@npm update -g npm-audit
	@pip install --upgrade safety pip-audit detect-secrets inspec
	@if command -v trivy >/dev/null 2>&1; then trivy --version; fi
	@if command -v gitleaks >/dev/null 2>&1; then gitleaks version; fi
	@echo "$(GREEN)Update complete$(NC)"

docs: ## Generate documentation
	@echo "$(BLUE)=== Documentation ===$(NC)"
	@echo "Documentation available in $(ROOT_DIR)/docs/"
	@echo "  - README.md: Comprehensive documentation"
	@echo "  - QUICKSTART.md: Quick start guide"
	@echo "  - Makefile targets: make help"

status: ## Show system status
	@echo "$(BLUE)=== Security Scanning System Status ===$(NC)"
	@echo ""
	@echo "$(GREEN)Configuration:$(NC)"
	@test -f $(CONFIG_FILE) && echo "  ✓ Config file exists" || echo "  ✗ Config file missing"
	@echo ""
	@echo "$(GREEN)Tools:$(NC)"
	@$(MAKE) verify-tools
	@echo ""
	@echo "$(GREEN)Reports:$(NC)"
	@REPORT_COUNT=$$(find $(REPORTS_DIR) -name "*-report.json" 2>/dev/null | wc -l); \
	echo "  Total reports: $$REPORT_COUNT"
	@LATEST_REPORT=$$(find $(REPORTS_DIR) -name "*-report.json" -type f -printf '%T@ %p\n' 2>/dev/null | sort -n | tail -1 | cut -d' ' -f2-); \
	if [ -n "$$LATEST_REPORT" ]; then \
		echo "  Latest: $$(basename $$LATEST_REPORT)"; \
	else \
		echo "  No reports found"; \
	fi
	@echo ""
	@echo "$(GREEN)Schedule:$(NC)"
	@$(MAKE) schedule-verify

ci-scan: ## Run scan suitable for CI/CD (fails on high/critical issues)
	@echo "$(BLUE)=== CI/CD Security Scan ===$(NC)"
	@$(MAKE) scan-all
	@echo ""
	@echo "$(BLUE)=== Checking for Critical/High Issues ===$(NC)"
	@CRITICAL=$$(find $(REPORTS_DIR) -name "*-report.json" -exec grep -l '"critical": [1-9]' {} \; 2>/dev/null | wc -l); \
	HIGH=$$(find $(REPORTS_DIR) -name "*-report.json" -exec grep -l '"high": [1-9]' {} \; 2>/dev/null | wc -l); \
	if [ $$CRITICAL -gt 0 ] || [ $$HIGH -gt 0 ]; then \
		echo "$(RED)Security issues found!$(NC)"; \
		echo "  Critical: $$CRITICAL reports"; \
		echo "  High: $$HIGH reports"; \
		exit 1; \
	else \
		echo "$(GREEN)No critical or high issues found$(NC)"; \
	fi

quick-scan: scan-sast scan-container scan-secret ## Run a quick security scan (SAST, Container, Secret only)

validate: test-config ## Validate system configuration

security-audit: scan-all alert ## Complete security audit (scan + alert)

help-ci: ## Show CI/CD integration examples
	@echo "$(BLUE)=== CI/CD Integration Examples ===$(NC)"
	@echo ""
	@echo "$(GREEN)GitHub Actions:$(NC)"
	@cat << 'EOF'
  - name: Security Scan
    run: |
      chmod +x scripts/*.sh
      make ci-scan
      make report
  - name: Upload Reports
    uses: actions/upload-artifact@v3
    with:
      name: security-reports
      path: reports/
EOF
	@echo ""
	@echo "$(GREEN)GitLab CI:$(NC)"
	@cat << 'EOF'
  security_scan:
    script:
      - chmod +x scripts/*.sh
      - make ci-scan
    artifacts:
      reports:
        junit: reports/*.xml
      paths:
        - reports/
EOF
	@echo ""
	@echo "$(GREEN)Jenkins:$(NC)"
	@cat << 'EOF'
  stage('Security Scan') {
    steps {
      sh 'chmod +x scripts/*.sh'
      sh 'make ci-scan'
    }
    post {
      always {
        archiveArtifacts artifacts: 'reports/**', allowEmptyArchive: true
      }
    }
  }
EOF

all: install setup scan-all schedule ## Complete installation and first scan

# Development targets
dev-setup: ## Setup for development
	@echo "$(BLUE)=== Development Setup ===$(NC)"
	@$(MAKE) setup
	@git config core.hooksPath .git-hooks || true

dev-test: ## Run development tests
	@echo "$(BLUE)=== Running Tests ===$(NC)"
	@$(MAKE) test
	@$(MAKE) test-setup

dev-clean: ## Clean development artifacts
	@echo "$(BLUE)=== Cleaning Development Artifacts ===$(NC)"
	@$(MAKE) clean
	@rm -rf $(ROOT_DIR)/.secrets.baseline.bak
	@rm -rf $(ROOT_DIR)/.gitleaksignore.bak

# Docker targets
docker-build: ## Build Docker image
	@echo "$(BLUE)=== Building Docker Image ===$(NC)"
	@docker build -t security-scanner .

docker-run: ## Run containerized security scan
	@echo "$(BLUE)=== Running Containerized Scan ===$(NC)"
	@docker run --rm -v "$$PWD":/app security-scanner scan

docker-interactive: ## Run interactive container
	@echo "$(BLUE)=== Running Interactive Container ===$(NC)"
	@docker run -it --rm -v "$$PWD":/app security-scanner /bin/bash

# Package targets
package: ## Create distribution package
	@echo "$(BLUE)=== Creating Distribution Package ===$(NC)"
	@mkdir -p dist/security-scanner
	@cp -r scripts/ config/ docs/ dist/security-scanner/
	@cp README.md .env.example Makefile dist/security-scanner/
	@tar -czf dist/security-scanner-$(shell date +%Y%m%d).tar.gz -C dist security-scanner
	@rm -rf dist/security-scanner
	@echo "$(GREEN)Package created in dist/$(NC)"

# Monitoring targets
monitor: ## Show monitoring dashboard (requires Grafana setup)
	@echo "$(BLUE)=== Security Dashboard ===$(NC)"
	@echo "Reports Summary:"
	@find $(REPORTS_DIR) -name "*-report.json" | while read report; do
		BASENAME=$$(basename "$$report" -report.json)
		echo "  $$BASENAME: $$(jq -r '.summary | to_entries | map("\(.key): \(.value)") | .[]' "$$report" 2>/dev/null | tr '\n' ', ')"
	done

# Utility targets
version: ## Show tool versions
	@echo "$(BLUE)=== Tool Versions ===$(NC)"
	@echo "SonarQube Scanner: $$(sonar-scanner --version 2>/dev/null || echo 'Not installed')"
	@echo "Trivy: $$(trivy --version 2>/dev/null || echo 'Not installed')"
	@echo "GitLeaks: $$(gitleaks version 2>/dev/null || echo 'Not installed')"
	@echo "npm: $$(npm --version 2>/dev/null || echo 'Not installed')"
	@echo "pip: $$(pip --version 2>/dev/null || echo 'Not installed')"
