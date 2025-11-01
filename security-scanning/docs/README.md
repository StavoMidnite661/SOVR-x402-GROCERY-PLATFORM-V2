# Security Scanning and Compliance Automation System

A comprehensive security scanning and compliance automation system that integrates multiple security tools to provide continuous security assessment and vulnerability management.

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Installation](#installation)
- [Configuration](#configuration)
- [Usage](#usage)
- [Tools Integrated](#tools-integrated)
- [Reports and Outputs](#reports-and-outputs)
- [Automation](#automation)
- [Troubleshooting](#troubleshooting)

## Overview

This system provides automated security scanning across multiple domains:

- **SAST (Static Application Security Testing)**: Code analysis for security vulnerabilities
- **DAST (Dynamic Application Security Testing)**: Runtime application security testing
- **Container Security**: Vulnerability scanning of container images
- **Dependency Scanning**: Check dependencies for known vulnerabilities
- **Infrastructure Scanning**: Cloud infrastructure security assessment
- **Compliance Automation**: Automated compliance checks
- **Secret Scanning**: Detect exposed secrets and credentials
- **License Compliance**: Ensure proper licensing of dependencies

## Features

✅ Comprehensive security scanning across multiple domains
✅ YAML-based configuration for easy customization
✅ Multiple report formats (JSON, HTML, PDF, CSV)
✅ Automated alerting through multiple channels (Slack, Email, PagerDuty, Teams)
✅ Vulnerability remediation workflows
✅ Cron-based automated scheduling
✅ CI/CD integration ready
✅ Policy enforcement
✅ Continuous compliance monitoring

## Installation

### Prerequisites

```bash
# Install required tools
npm install -g @sonarwhal/sonarjs  # For SAST
brew install trivy                 # For container scanning (macOS)
apt-get install trivy             # For container scanning (Ubuntu)
npm install -g npm-audit          # For dependency scanning
pip install safety pip-audit      # For Python dependency scanning
brew install gitleaks              # For secret scanning (macOS)
apt-get install gitleaks          # For secret scanning (Ubuntu)
pip install detect-secrets         # For secret scanning
pip install inspec                 # For compliance checks
npm install -g licensee           # For license scanning
```

### Setup

1. Clone or download this repository
2. Install all prerequisites
3. Configure your settings in `config/security-config.yaml`
4. Run the security scan:
   ```bash
   chmod +x scripts/run-security-scan.sh
   ./scripts/run-security-scan.sh scan
   ```

## Configuration

All configuration is managed through `config/security-config.yaml`. Key sections include:

### Security Tools Configuration

```yaml
# SAST with SonarQube
sast:
  sonarqube:
    enabled: true
    server_url: "http://localhost:9000"
    project_key: "my-project"
    quality_gate: "Security_Hotspots"

# DAST with OWASP ZAP
dast:
  zap:
    enabled: true
    target_url: "http://localhost:3000"
    spider_scan: true
    active_scan: true

# Container Scanning with Trivy
container_scanning:
  trivy:
    enabled: true
    severity: "CRITICAL,HIGH,MEDIUM,LOW"
    image_sources:
      - "myapp:latest"

# And more...
```

### Alerting Configuration

```yaml
alerting:
  real_time:
    enabled: true
    threshold: "HIGH"
  
  slack:
    enabled: true
    webhook_url: "https://hooks.slack.com/..."
    channel: "#security-alerts"
  
  email:
    enabled: true
    smtp_server: "smtp.example.com"
    to_addresses:
      - "security-team@example.com"
```

### Policy Enforcement

```yaml
policy_enforcement:
  enabled: true
  policies:
    - name: "no_high_vulnerabilities"
      type: "sast"
      severity_threshold: "HIGH"
      action: "fail"
```

## Usage

### Run All Scans

```bash
./scripts/run-security-scan.sh scan
```

### Run Specific Scan Type

```bash
./scripts/run-security-scan.sh sast        # Static analysis
./scripts/run-security-scan.sh dast        # Dynamic testing
./scripts/run-security-scan.sh container   # Container scanning
./scripts/run-security-scan.sh dependency  # Dependency scanning
./scripts/run-security-scan.sh secret      # Secret scanning
./scripts/run-security-scan.sh compliance  # Compliance checks
```

### Generate Reports

```bash
./scripts/run-security-scan.sh report
```

### Send Alerts

```bash
./scripts/run-security-scan.sh alert
```

### Automated Scheduling

Install cron-based automation:

```bash
./scripts/scheduler.sh install
```

Show current schedule:

```bash
./scripts/scheduler.sh show
```

### Command Line Options

```bash
./scripts/run-security-scan.sh [COMMAND] [OPTIONS]

Commands:
  scan           Run all security scans
  sast           Run SAST only
  dast           Run DAST only
  container      Run container scanning only
  dependency     Run dependency scanning only
  infrastructure Run infrastructure scanning only
  compliance     Run compliance checks only
  secret         Run secret scanning only
  report         Generate reports
  alert          Send alerts

Options:
  -c, --config CONFIG   Specify config file
  -f, --format FORMAT   Output format (json, html, pdf)
  -o, --output-dir DIR  Output directory
  -v, --verbose         Verbose output
  -q, --quiet           Suppress output
  --severity FILTER     Filter by severity
  --dry-run            Show what would be done
```

## Tools Integrated

### Security Scanning Tools

1. **SonarQube** - Static Application Security Testing (SAST)
   - Code quality and security analysis
   - 25+ programming languages supported
   - Quality gates and security hotspots

2. **OWASP ZAP** - Dynamic Application Security Testing (DAST)
   - Automated and manual security testing
   - Spider and AJAX spider for discovery
   - Active scanning for vulnerability detection

3. **Trivy** - Container Vulnerability Scanner
   - Scan container images and filesystems
   - Detect OS and library vulnerabilities
   - Support for multiple output formats (SARIF, JSON, HTML)

4. **GitLeaks** - Secret Scanner
   - Detect secrets in code and git history
   - Customizable detection rules
   - Support for 150+ secret types

5. **TruffleHog** - Secret and Credential Scanner
   - Deep git history scanning
   - High-accuracy detection
   - Professional secret types support

6. **npm audit** - Node.js Dependency Scanner
   - Scan package.json dependencies
   - Check for known vulnerabilities
   - Automated security advisory integration

7. **Safety** - Python Security Scanner
   - Check Python dependencies
   - 4000+ known security vulnerabilities
   - Continuous security monitoring

8. **ScoutSuite** - Multi-Cloud Security Scanner
   - AWS, Azure, GCP security assessment
   - Automated security auditing
   - Compliance reporting

9. **Chef InSpec** - Compliance Automation
   - Infrastructure compliance testing
   - CIS, NIST, PCI DSS benchmarks
   - Custom compliance profiles

10. **Detect-Secrets** - Enterprise Secret Detection
    - Prevent secrets in code
    - Pre-commit hook support
    - False positive reduction

### Output Formats

- **JSON** - Machine-readable reports for CI/CD
- **HTML** - Human-readable web reports
- **PDF** - Formal reports and documentation
- **SARIF** - Static Analysis Results Interchange Format
- **CSV** - Data analysis and reporting

### Alerting Channels

- **Email** - SMTP-based notifications
- **Slack** - Team communication integration
- **PagerDuty** - Incident response integration
- **Microsoft Teams** - Collaboration platform integration
- **Jira** - Ticketing system integration
- **GitHub/GitLab Issues** - Automated issue creation

## Reports and Outputs

### Report Location

All reports are stored in the `reports/` directory:

```
reports/
├── sast-report.json              # SAST findings
├── dast-report.json              # DAST findings
├── container-scan-report.json    # Container vulnerabilities
├── dependency-scan-report.json   # Dependency vulnerabilities
├── secret-scan-report.json       # Secret findings
├── infrastructure-scan-report.json # Infrastructure findings
├── compliance-report.json        # Compliance results
├── license-scan-report.json      # License compliance
├── security-report.html          # Comprehensive HTML report
├── security-report.json          # Comprehensive JSON report
├── security-report.pdf           # PDF report
└── security-summary.csv          # CSV summary
```

### Report Structure

Each report contains:

- **Scan metadata** (timestamp, tool version, configuration)
- **Summary statistics** (vulnerability counts by severity)
- **Detailed findings** (specific vulnerabilities with remediation guidance)
- **Recommendations** (best practices and next steps)
- **References** (links to resources and documentation)

## Automation

### Cron-Based Automation

The scheduler creates cron jobs for automated scanning:

```bash
# Install scheduler
./scripts/scheduler.sh install

# Verify installation
./scripts/scheduler.sh verify

# Show current schedule
./scripts/scheduler.sh show
```

### CI/CD Integration

Integrate with your CI/CD pipeline:

```yaml
# .github/workflows/security-scan.yml
name: Security Scan
on: [push, pull_request]
jobs:
  security-scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2
      - name: Run Security Scan
        run: ./scripts/run-security-scan.sh scan
```

### Pre-commit Hooks

Prevent secrets from being committed:

```bash
# Install detect-secrets hook
detect-secrets install --baseline .secrets.baseline
```

## Remediation Workflows

The system includes automated remediation workflows:

1. **Vulnerability Detection** - Automated scanning
2. **Ticket Creation** - Generate tasks for development teams
3. **Alert Distribution** - Notify relevant stakeholders
4. **Progress Tracking** - Monitor remediation efforts
5. **Verification** - Re-scan after fixes

### Remediation Priorities

- **Critical** - 24 hours
- **High** - 72 hours (3 days)
- **Medium** - 1 week
- **Low** - 30 days

## Troubleshooting

### Common Issues

#### Tool Not Found

```bash
# Install missing tools
npm install -g npm-audit
pip install safety pip-audit
brew install trivy gitleaks
```

#### Permission Denied

```bash
chmod +x scripts/*.sh
chmod +x scripts/run-security-scan.sh
```

#### SonarQube Connection Failed

```bash
# Check if SonarQube is running
curl http://localhost:9000/api/system/health

# Start SonarQube if needed
docker run -d --name sonarqube -p 9000:9000 sonarqube
```

#### ZAP Not Running

```bash
# Start OWASP ZAP
docker run -d --name zaproxy -p 8080:8080 owasp/zap2docker-stable
```

### Log Files

Check logs for detailed error information:

```bash
# View scan logs
tail -f logs/security-scan.log

# View specific tool logs
tail -f logs/sast-output.log
tail -f logs/zap-output.log
```

### Configuration Validation

Validate your configuration:

```bash
# Check YAML syntax
yq eval '.sast.sonarqube.enabled' config/security-config.yaml
```

### Re-run with Debug Output

```bash
./scripts/run-security-scan.sh scan --verbose --dry-run
```

## Best Practices

1. **Regular Scanning**: Schedule scans daily or on every commit
2. **Fix High/Critical Issues First**: Prioritize by severity
3. **Keep Tools Updated**: Regular updates ensure latest vulnerability detection
4. **Document Exceptions**: Document accepted risks and exceptions
5. **Automate Remediation**: Use automated fixes where possible
6. **Monitor Progress**: Track vulnerability trends over time
7. **Train Teams**: Ensure developers understand security best practices
8. **Review Policies**: Regularly review and update security policies

## Security Considerations

- Never commit API keys or credentials
- Use environment variables for sensitive configuration
- Restrict access to scan results
- Regularly rotate credentials used for scanning
- Review and audit scan configurations

## Contributing

To contribute to this project:

1. Follow security best practices
2. Test changes thoroughly
3. Update documentation
4. Add appropriate logging
5. Follow the existing code style

## License

This project is provided as-is for educational and security assessment purposes.

## Support

For issues, questions, or contributions, please refer to your security team or create an issue in your project repository.

---

**Remember**: This system is a tool to assist security efforts. Always combine automated scanning with manual security reviews and penetration testing for comprehensive security coverage.
