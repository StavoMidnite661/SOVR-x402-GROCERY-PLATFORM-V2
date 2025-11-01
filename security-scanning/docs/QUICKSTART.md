# Quick Start Guide

This guide will help you get started with the Security Scanning and Compliance Automation System.

## 5-Minute Setup

### Step 1: Install Prerequisites

```bash
# Install common security tools
npm install -g npm-audit

pip install safety pip-audit

# Install container scanning
apt-get update && apt-get install -y trivy

# Install secret scanning
apt-get install -y gitleaks
pip install detect-secrets

# Install compliance tools
pip install inspec
```

### Step 2: Configure Basic Settings

Edit `config/security-config.yaml`:

```yaml
# Set your target URL for DAST
dast:
  zap:
    target_url: "http://localhost:3000"  # Change to your app

# Configure email alerts
remediation:
  integration:
    email:
      enabled: true
      smtp_server: "smtp.yourdomain.com"
      from_address: "security-bot@yourdomain.com"
      to_addresses:
        - "security-team@yourdomain.com"
```

### Step 3: Run Your First Scan

```bash
# Make scripts executable
chmod +x scripts/*.sh

# Run a complete security scan
./scripts/run-security-scan.sh scan
```

### Step 4: View Results

```bash
# Open HTML report
open reports/security-report.html

# Or view JSON directly
cat reports/security-report.json | jq
```

## Common Use Cases

### 1. Scan Before Deployment

```bash
# Run all scans
./scripts/run-security-scan.sh scan

# Generate report
./scripts/run-security-scan.sh report

# Check exit code for CI/CD
./scripts/run-security-scan.sh scan
echo $?  # 0 = success, 1 = security issues found
```

### 2. Check for Secrets Before Committing

```bash
# Run only secret scanning
./scripts/run-security-scan.sh secret

# Install pre-commit hook
detect-secrets install --baseline .secrets.baseline
```

### 3. Scan Dependencies

```bash
# Check Node.js dependencies
./scripts/run-security-scan.sh dependency

# Review high/critical vulnerabilities
cat reports/dependency-scan-report.json | jq '.results | to_entries[] | select(.value.vulnerabilities > 0)'
```

### 4. Setup Automated Scanning

```bash
# Install cron schedule
./scripts/scheduler.sh install

# Verify schedule
./scripts/scheduler.sh show
```

### 5. Generate Compliance Report

```bash
# Run compliance checks
./scripts/run-security-scan.sh compliance

# View compliance score
cat reports/compliance-report.json | jq '.summary'
```

## Typical Workflow

### Daily Security Scan

```bash
#!/bin/bash
# daily-security-check.sh

# Run all scans
./scripts/run-security-scan.sh scan

# Check for critical issues
CRITICAL_COUNT=$(find reports/ -name "*-report.json" -exec grep -l '"critical": [1-9]' {} \; | wc -l)

if [ $CRITICAL_COUNT -gt 0 ]; then
    echo "Critical issues found! Sending alerts..."
    ./scripts/run-security-scan.sh alert
fi
```

### CI/CD Integration

```yaml
# .github/workflows/security.yml
name: Security Scan
on: [pull_request]
jobs:
  security-scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Run Security Scan
        run: |
          chmod +x scripts/*.sh
          ./scripts/run-security-scan.sh scan
          
      - name: Upload Security Reports
        uses: actions/upload-artifact@v3
        with:
          name: security-reports
          path: reports/
```

### Pre-commit Security Hook

```yaml
# .pre-commit-config.yaml
repos:
  - repo: local
    hooks:
      - id: security-scan
        name: Security Scan
        entry: ./scripts/run-security-scan.sh
        args: [scan]
        language: script
        pass_filenames: false
        always_run: true
```

## Customization Examples

### Add Custom Secret Patterns

Edit `config/.gitleaks.toml`:

```toml
[[rules]]
  id = "Custom API Key"
  description = "Custom API Key Format"
  regex = '''CUSTOM_[A-Z0-9]{32}'''
  keywords = ["CUSTOM_"]
  severity = "HIGH"
```

### Configure Severity Thresholds

Edit `config/security-config.yaml`:

```yaml
policy_enforcement:
  policies:
    - name: "strict_policy"
      type: "sast"
      severity_threshold: "MEDIUM"  # Fail on MEDIUM and above
      action: "fail"
```

### Add Custom Compliance Checks

Create custom InSpec profile:

```ruby
# custom-profile/controls/custom.rb
control 'custom-01' do
  title 'Custom Security Check'
  desc 'Ensure custom security requirement is met'
  
  describe file('/etc/security/custom.conf') do
    it { should exist }
    its('content') { should match /enabled=true/ }
  end
end
```

## Troubleshooting Quick Fixes

### Issue: "Command not found" errors

```bash
# Fix: Install missing tools
npm install -g npm-audit
pip install safety
apt-get install trivy gitleaks
```

### Issue: Permission denied

```bash
# Fix: Make scripts executable
chmod +x scripts/*.sh
```

### Issue: No vulnerabilities found

```bash
# Check if scans ran
ls -la reports/*-report.json

# Run with verbose output
./scripts/run-security-scan.sh scan --verbose
```

### Issue: High memory usage

```bash
# Limit concurrent scans
sed -i 's/max_concurrent_scans: 3/max_concurrent_scans: 1/' config/security-config.yaml
```

### Issue: Slow scans

```bash
# Skip DAST (slower)
./scripts/run-security-scan.sh scan --tool sast

# Or adjust ZAP timeout
sed -i 's/scan_timeout: 3600/scan_timeout: 600/' config/security-config.yaml
```

## Integration Examples

### Slack Integration

```yaml
# config/security-config.yaml
alerting:
  slack:
    enabled: true
    webhook_url: "https://hooks.slack.com/services/YOUR/SLACK/WEBHOOK"
    channel: "#security-alerts"
```

### Email Integration

```yaml
alerting:
  email:
    enabled: true
    smtp_server: "smtp.gmail.com"
    smtp_port: 587
    smtp_username: "bot@yourdomain.com"
    smtp_password: "${SMTP_PASSWORD}"
    from_address: "security-bot@yourdomain.com"
    to_addresses:
      - "security-team@yourdomain.com"
      - "dev-team@yourdomain.com"
```

### Jira Integration

```yaml
remediation:
  integration:
    jira:
      enabled: true
      url: "https://yourcompany.atlassian.net"
      project_key: "SEC"
      username: "${JIRA_USERNAME}"
      api_token: "${JIRA_API_TOKEN}"
```

## Next Steps

1. ✅ Review all generated reports
2. ✅ Fix critical and high severity issues first
3. ✅ Set up automated scanning schedule
4. ✅ Configure alerting channels
5. ✅ Train your development team
6. ✅ Integrate with CI/CD pipeline
7. ✅ Monitor security trends over time
8. ✅ Update security policies regularly

## Getting Help

- Check `logs/security-scan.log` for detailed errors
- Run with `--dry-run` to see what would be executed
- Use `--verbose` for detailed output
- Review `docs/README.md` for comprehensive documentation

## Performance Tips

- Schedule heavy scans (DAST, infrastructure) during off-hours
- Use `--tool` to run specific scans when needed
- Adjust scan timeouts in configuration
- Run container scans less frequently
- Use parallel execution for faster results

## Security Best Practices

- Never commit API keys or credentials
- Use environment variables for sensitive config
- Restrict access to scan results
- Regular tool updates
- Document accepted risks
- Review and rotate credentials
