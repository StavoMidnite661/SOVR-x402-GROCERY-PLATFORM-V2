# Security Scanning and Compliance Automation System

[![Security](https://img.shields.io/badge/Security-Comprehensive-brightgreen.svg)](https://github.com)
[![Compliance](https://img.shields.io/badge/Compliance-Automated-blue.svg)](https://github.com)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A comprehensive, automated security scanning and compliance automation system that integrates multiple security tools to provide continuous security assessment, vulnerability detection, and compliance monitoring.

## 🚀 Quick Start

```bash
# 1. Install tools
make install

# 2. Configure
cp .env.example .env
# Edit config/security-config.yaml

# 3. Run security scan
make scan

# 4. Generate reports
make report

# 5. View results
open reports/security-report.html
```

## 📊 What's Included

### Security Scanning Tools

| Tool | Purpose | Coverage |
|------|---------|----------|
| **SonarQube** | SAST (Static Analysis) | Code vulnerabilities, security hotspots |
| **OWASP ZAP** | DAST (Dynamic Testing) | Runtime security testing |
| **Trivy** | Container Scanning | Image & filesystem vulnerabilities |
| **GitLeaks** | Secret Detection | Exposed credentials & API keys |
| **npm audit** | Node.js Dependencies | Package vulnerabilities |
| **Safety** | Python Dependencies | PyPI security advisories |
| **ScoutSuite** | Infrastructure | Cloud security assessment |
| **Chef InSpec** | Compliance | CIS, NIST, PCI DSS checks |
| **TruffleHog** | Secret Scanning | Deep git history analysis |
| **Detect-Secrets** | Enterprise Secrets | Pre-commit secret detection |

### Features

✅ **Multi-Domain Security Coverage**
- Static and dynamic application security testing
- Container and infrastructure vulnerability scanning
- Secret and credential detection
- Dependency and license compliance
- Automated compliance verification

✅ **Comprehensive Reporting**
- HTML reports with executive summaries
- JSON reports for automation
- PDF documents for formal reporting
- CSV exports for data analysis
- SARIF format for CI/CD integration

✅ **Automated Alerting & Workflows**
- Slack, Email, PagerDuty, Teams notifications
- Automated ticket creation (Jira, GitHub, GitLab)
- Severity-based prioritization
- SLA tracking and escalation
- Custom remediation workflows

✅ **CI/CD Integration**
- GitHub Actions, GitLab CI, Jenkins support
- Pre-commit hooks for secrets prevention
- Fail-fast on critical vulnerabilities
- Parallel scan execution
- Configurable thresholds

✅ **Compliance Automation**
- CIS, NIST, PCI DSS benchmarks
- Custom compliance profiles
- Continuous compliance monitoring
- Automated policy enforcement
- Compliance score tracking

## 📁 Project Structure

```
security-scanning/
├── config/                    # Configuration files
│   ├── security-config.yaml   # Main configuration
│   ├── .gitleaks.toml         # Secret detection rules
│   ├── .trivyignore          # Vulnerability filters
│   └── .secrets.baseline      # Detect-secrets baseline
│
├── scripts/                   # Automation scripts
│   ├── run-security-scan.sh   # Main orchestrator
│   ├── sast-scan.sh          # Static analysis
│   ├── dast-scan.sh          # Dynamic testing
│   ├── container-scan.sh     # Container security
│   ├── dependency-scan.sh    # Dependency scanning
│   ├── secret-scan.sh        # Secret detection
│   ├── infrastructure-scan.sh # Infrastructure audit
│   ├── compliance-scan.sh    # Compliance checks
│   ├── license-scan.sh       # License compliance
│   ├── remediation-workflow.sh # Workflow automation
│   ├── send-alerts.sh        # Alert dispatch
│   ├── generate-reports.sh   # Report generation
│   └── scheduler.sh          # Cron automation
│
├── reports/                   # Generated reports
│   ├── security-report.html  # Executive report
│   ├── security-report.json  # Detailed findings
│   ├── security-report.pdf   # PDF summary
│   └── *-report.json         # Individual tool outputs
│
├── workflows/                 # Remediation tracking
├── alerts/                    # Alert history
├── templates/                 # Report templates
├── docs/                      # Documentation
│   ├── README.md             # This file
│   └── QUICKSTART.md         # Quick start guide
│
├── .env.example              # Environment template
└── Makefile                  # Build automation
```

## 🔧 Configuration

### Quick Configuration

Edit `config/security-config.yaml`:

```yaml
# Target application for DAST
dast:
  zap:
    target_url: "http://your-app:3000"

# Enable email alerts
alerting:
  email:
    enabled: true
    smtp_server: "smtp.yourcompany.com"
    to_addresses:
      - "security@yourcompany.com"

# Configure compliance thresholds
policy_enforcement:
  policies:
    - name: "no_critical_vulnerabilities"
      severity_threshold: "CRITICAL"
      action: "fail"
```

### Environment Variables

Copy `.env.example` to `.env` and configure:

```bash
# Alerting
SLACK_WEBHOOK_URL=https://hooks.slack.com/services/YOUR/SLACK/WEBHOOK
SMTP_PASSWORD=your_smtp_password

# SonarQube
SONAR_HOST_URL=http://localhost:9000
SONAR_TOKEN=your_sonar_token

# AWS (for infrastructure scanning)
AWS_ACCESS_KEY_ID=your_aws_key
AWS_SECRET_ACCESS_KEY=your_aws_secret
```

See `.env.example` for complete list of options.

## 🎯 Common Use Cases

### 1. Pre-Deployment Security Check

```bash
# Quick scan before deployment
make quick-scan

# Full security audit
make security-audit
```

### 2. CI/CD Integration

```yaml
# .github/workflows/security.yml
name: Security Scan
on: [push, pull_request]
jobs:
  security:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Run Security Scan
        run: |
          chmod +x scripts/*.sh
          make ci-scan
      - name: Upload Reports
        uses: actions/upload-artifact@v3
        with:
          name: security-reports
          path: reports/
```

### 3. Prevent Secrets in Code

```bash
# Install pre-commit hook
detect-secrets install --baseline .secrets.baseline

# Manual secret scan
make scan-secret
```

### 4. Compliance Monitoring

```bash
# Run compliance checks
make scan-compliance

# View compliance score
cat reports/compliance-report.json | jq '.summary'
```

### 5. Automated Scanning Schedule

```bash
# Install cron schedule
make schedule

# Verify schedule
make schedule-show
```

## 📈 Report Examples

### Executive Summary

```html
🛡️ Security Scan Report
━━━━━━━━━━━━━━━━━━━━━━

📊 Executive Summary
Total Vulnerabilities: 42
  Critical: 3  ████
  High:      8  ████████
  Medium:    15  ████████████████
  Low:       16  █████████████████

Compliance Score: 87%

🎯 Required Actions
- Critical: Address within 24 hours
- High: Address within 72 hours
- Medium: Address within 1 week
```

### JSON Report Structure

```json
{
  "scan_type": "SAST",
  "tool": "SonarQube",
  "timestamp": "2024-01-01T00:00:00Z",
  "summary": {
    "total_issues": 25,
    "critical": 2,
    "high": 5,
    "medium": 10,
    "low": 8
  },
  "findings": [
    {
      "severity": "HIGH",
      "title": "SQL Injection Vulnerability",
      "location": "src/user.py:45",
      "description": "User input not sanitized..."
    }
  ]
}
```

## 🛠️ Makefile Targets

| Target | Description |
|--------|-------------|
| `make help` | Show all available targets |
| `make install` | Install required tools |
| `make setup` | Initial system setup |
| `make scan` | Run all security scans |
| `make scan-sast` | Run SAST only |
| `make scan-dast` | Run DAST only |
| `make scan-container` | Container scanning |
| `make scan-secret` | Secret detection |
| `make report` | Generate reports |
| `make alert` | Send alerts |
| `make schedule` | Install cron automation |
| `make ci-scan` | CI/CD-friendly scan |
| `make clean` | Clean generated files |
| `make status` | Show system status |
| `make verify-tools` | Check tool installation |

## 📚 Documentation

- **[README.md](docs/README.md)** - Comprehensive documentation
- **[QUICKSTART.md](docs/QUICKSTART.md)** - Quick start guide

## 🔒 Security Features

### Vulnerability Detection

- **SAST**: Detect security issues in source code
- **DAST**: Identify runtime vulnerabilities
- **Container**: Scan images for known CVEs
- **Dependencies**: Check for vulnerable packages
- **Secrets**: Find exposed credentials
- **Infrastructure**: Assess cloud security posture

### Compliance Automation

- **CIS Benchmarks**: Linux, Docker, Kubernetes
- **NIST Framework**: Cybersecurity framework alignment
- **PCI DSS**: Payment card industry compliance
- **HIPAA**: Healthcare data protection
- **Custom Policies**: Define your own standards

### Alerting & Notification

- **Slack**: Real-time team notifications
- **Email**: Formal reporting
- **PagerDuty**: Critical alert escalation
- **Teams**: Microsoft Teams integration
- **Jira/GitHub**: Automated ticket creation

## 🚨 Severity Levels & SLAs

| Severity | SLA | Actions |
|----------|-----|---------|
| **Critical** | 24 hours | Immediate patch or mitigation |
| **High** | 72 hours | Schedule urgent remediation |
| **Medium** | 1 week | Plan within sprint |
| **Low** | 30 days | Address during maintenance |

## 🔧 Troubleshooting

### Tools Not Found

```bash
make verify-tools  # Check what's missing
make install       # Install missing tools
```

### Permission Denied

```bash
chmod +x scripts/*.sh
```

### No Reports Generated

```bash
make scan          # Run scan first
make report        # Generate reports
```

### Scan Too Slow

```bash
# Skip DAST (slower scan)
./scripts/run-security-scan.sh scan --tool sast

# Limit concurrent scans
sed -i 's/max_concurrent_scans: 3/max_concurrent_scans: 1/' config/security-config.yaml
```

## 💡 Best Practices

1. **Schedule Regular Scans**
   - Daily scans for development branches
   - Full scans on main branch
   - Weekly compliance audits

2. **Fix Issues by Priority**
   - Critical: Immediate action required
   - High: Address within sprint
   - Medium: Plan for next sprint
   - Low: Include in technical debt

3. **Automate Everything**
   - Integrate with CI/CD pipeline
   - Set up automated alerting
   - Use pre-commit hooks
   - Schedule regular scans

4. **Monitor Trends**
   - Track vulnerability counts over time
   - Monitor compliance scores
   - Review and adjust SLAs
   - Update policies regularly

5. **Team Collaboration**
   - Clear assignment of remediation tasks
   - Regular security reviews
   - Cross-team communication
   - Continuous improvement

## 📊 Metrics & KPIs

Track these metrics to measure security posture:

- **Vulnerability Count**: Total issues by severity
- **Mean Time to Remediation**: Time to fix issues
- **Compliance Score**: Percentage compliance
- **False Positive Rate**: Accuracy of detection
- **Coverage**: Percentage of codebase scanned

## 🤝 Contributing

To contribute:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

Ensure:
- Code follows security best practices
- Documentation is updated
- Tests pass successfully
- No secrets in code

## 📄 License

This project is provided as-is for educational and security assessment purposes.

## ⚠️ Disclaimer

This tool performs automated security scanning but cannot guarantee the complete security of your systems. Always combine automated scanning with manual security reviews and penetration testing. The system generates reports based on available tools and configurations - review all findings carefully before taking action.

## 📞 Support

For issues or questions:

1. Check the [troubleshooting guide](#-troubleshooting)
2. Review configuration files
3. Check logs in `logs/security-scan.log`
4. Run with `--verbose` for detailed output
5. Contact your security team

## 🎓 Additional Resources

- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [SANS Top 25](https://www.sans.org/top25-software-errors/)
- [CWE Database](https://cwe.mitre.org/)
- [NIST Cybersecurity Framework](https://www.nist.gov/cyberframework)
- [CIS Benchmarks](https://www.cisecurity.org/cis-benchmarks/)

---

**Built with ❤️ for better security**

**Last Updated**: 2024-01-01
