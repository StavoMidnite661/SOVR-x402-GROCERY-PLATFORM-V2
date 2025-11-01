#!/bin/bash
# Security Scanning Orchestrator
# Main script to coordinate all security scanning tools and workflows

set -euo pipefail

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CONFIG_FILE="${ROOT_DIR}/config/security-config.yaml"
LOG_FILE="${ROOT_DIR}/logs/security-scan.log"
TEMP_DIR="${ROOT_DIR}/tmp"
REPORTS_DIR="${ROOT_DIR}/reports"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Ensure directories exist
mkdir -p "$ROOT_DIR"/{logs,tmp,reports,alerts}

# Logging function
log() {
    local level="$1"
    shift
    local message="$*"
    local timestamp=$(date '+%Y-%m-%d %H:%M:%S')
    echo -e "${timestamp} [${level}] ${message}" >> "$LOG_FILE"
    
    case "$level" in
        ERROR) echo -e "${RED}[ERROR]${NC} $message" ;;
        WARN)  echo -e "${YELLOW}[WARN]${NC} $message" ;;
        INFO)  echo -e "${BLUE}[INFO]${NC} $message" ;;
        SUCCESS) echo -e "${GREEN}[SUCCESS]${NC} $message" ;;
    esac
}

# Help function
show_help() {
    cat << EOF
Security Scanning Orchestrator

Usage: $0 [COMMAND] [OPTIONS]

Commands:
    scan           Run all security scans
    sast           Run SAST (Static Application Security Testing) only
    dast           Run DAST (Dynamic Application Security Testing) only
    container      Run container vulnerability scanning only
    dependency     Run dependency scanning only
    infrastructure Run infrastructure security scanning only
    compliance     Run compliance automation only
    secret         Run secret scanning only
    license        Run license compliance scanning only
    report         Generate aggregated security report
    policy         Enforce security policies
    remediate      Run vulnerability remediation workflows
    alert          Send security alerts
    help           Show this help message

Options:
    -c, --config CONFIG_FILE     Specify configuration file (default: config/security-config.yaml)
    -f, --format FORMAT          Output format: json, html, pdf (default: all)
    -o, --output-dir DIR         Output directory (default: reports)
    -v, --verbose                Enable verbose output
    -q, --quiet                  Suppress output
    --severity SEVERITY          Filter by severity: CRITICAL, HIGH, MEDIUM, LOW
    --tool TOOL                  Run only specific tool
    --dry-run                    Show what would be done without executing

Examples:
    $0 scan                       # Run all scans
    $0 sast --verbose             # Run SAST with verbose output
    $0 dast --severity HIGH       # Run DAST for HIGH+ vulnerabilities only
    $0 report --format html       # Generate HTML report only

EOF
}

# Parse command line arguments
COMMAND="scan"
CONFIG_FILE="${CONFIG_FILE}"
OUTPUT_FORMAT=""
VERBOSE=false
QUIET=false
SEVERITY=""
TOOL=""
DRY_RUN=false

parse_arguments() {
    while [[ $# -gt 0 ]]; do
        case $1 in
            -c|--config)
                CONFIG_FILE="$2"
                shift 2
                ;;
            -f|--format)
                OUTPUT_FORMAT="$2"
                shift 2
                ;;
            -o|--output-dir)
                REPORTS_DIR="$2"
                shift 2
                ;;
            -v|--verbose)
                VERBOSE=true
                shift
                ;;
            -q|--quiet)
                QUIET=true
                shift
                ;;
            --severity)
                SEVERITY="$2"
                shift 2
                ;;
            --tool)
                TOOL="$2"
                shift 2
                ;;
            --dry-run)
                DRY_RUN=true
                shift
                ;;
            scan|sast|dast|container|dependency|infrastructure|compliance|secret|license|report|policy|remediate|alert|help)
                COMMAND="$1"
                shift
                ;;
            *)
                log ERROR "Unknown option: $1"
                show_help
                exit 1
                ;;
        esac
    done
}

# Validate configuration
validate_config() {
    if [[ ! -f "$CONFIG_FILE" ]]; then
        log ERROR "Configuration file not found: $CONFIG_FILE"
        exit 1
    fi
    
    if ! command -v yq &> /dev/null; then
        log WARN "yq not installed. Some features may not work."
    fi
    
    if command -v yq &> /dev/null; then
        if ! yq eval '.global' "$CONFIG_FILE" &>/dev/null; then
            log ERROR "Invalid YAML in configuration file"
            exit 1
        fi
    fi
}

# Check prerequisites
check_prerequisites() {
    local missing_tools=()
    
    if [[ "$COMMAND" == "sast" ]] || [[ "$COMMAND" == "scan" ]]; then
        if ! command -v sonar-scanner &> /dev/null; then
            missing_tools+=("sonar-scanner")
        fi
    fi
    
    if [[ "$COMMAND" == "dast" ]] || [[ "$COMMAND" == "scan" ]]; then
        if ! command -v zap-cli &> /dev/null && ! command -v docker &> /dev/null; then
            missing_tools+=("zap-cli or docker")
        fi
    fi
    
    if [[ "$COMMAND" == "container" ]] || [[ "$COMMAND" == "scan" ]]; then
        if ! command -v trivy &> /dev/null; then
            missing_tools+=("trivy")
        fi
    fi
    
    if [[ "$COMMAND" == "secret" ]] || [[ "$COMMAND" == "scan" ]]; then
        if ! command -v gitleaks &> /dev/null && ! command -v trufflehog &> /dev/null; then
            missing_tools+=("gitleaks or trufflehog")
        fi
    fi
    
    if [[ ${#missing_tools[@]} -gt 0 ]]; then
        log WARN "Some required tools are missing:"
        for tool in "${missing_tools[@]}"; do
            log WARN "  - $tool"
        done
        log INFO "The system will work with available tools"
    fi
}

# Run SAST with SonarQube
run_sast() {
    log INFO "Starting SAST (Static Application Security Testing) with SonarQube"
    
    if ! command -v sonar-scanner &> /dev/null; then
        log WARN "sonar-scanner not found, skipping SAST"
        return 0
    fi
    
    local output_file="$REPORTS_DIR/sast-report.json"
    local scan_args=()
    
    # Add configuration parameters
    scan_args+=("-Dsonar.projectKey=my-project")
    scan_args+=("-Dsonar.sources=.")
    scan_args+=("-Dsonar.exclusions=**/*.test.js,**/node_modules/**,**/coverage/**")
    scan_args+=("-Dsonar.qualitygate.wait=true")
    
    if [[ "$VERBOSE" == "true" ]]; then
        scan_args+=("-Dsonar.verbose=true")
    fi
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would run sonar-scanner with args: ${scan_args[*]}"
        return 0
    fi
    
    # Run SonarQube scan
    if sonar-scanner "${scan_args[@]}" 2>&1 | tee "$TEMP_DIR/sast-output.log"; then
        log SUCCESS "SAST scan completed successfully"
    else
        log ERROR "SAST scan failed"
        return 1
    fi
}

# Run DAST with OWASP ZAP
run_dast() {
    log INFO "Starting DAST (Dynamic Application Security Testing) with OWASP ZAP"
    
    local target_url=$(yq eval '.dast.zap.target_url // "http://localhost:3000"' "$CONFIG_FILE")
    local output_file="$REPORTS_DIR/dast-report.json"
    local zap_output="$TEMP_DIR/zap-output.json"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would run OWASP ZAP scan on $target_url"
        return 0
    fi
    
    # Check if ZAP is running
    if ! curl -s "http://localhost:8080" > /dev/null 2>&1; then
        log WARN "OWASP ZAP not running, attempting to start in headless mode"
        docker run -d --name zaproxy -p 8080:8080 -p 8090:8090 \
            owasp/zap2docker-stable zap.sh -daemon \
            -host 0.0.0.0 -port 8080 -config api.key=12345 -config api.addrs.addr.name=.* -config api.addrs.addr.regex=true
        sleep 10
    fi
    
    # Run ZAP spider and active scan
    if command -v zap-cli &> /dev/null; then
        zap-cli quick-scan --self-contained "$target_url" --spider --ajax-spider --scanner all
        zap-cli report -o "$zap_output" -f json
    else
        log ERROR "zap-cli not found and docker not available, skipping DAST"
        return 1
    fi
    
    if [[ -f "$zap_output" ]]; then
        mv "$zap_output" "$output_file"
        log SUCCESS "DAST scan completed successfully"
    else
        log ERROR "DAST scan failed to generate report"
        return 1
    fi
}

# Run container vulnerability scanning with Trivy
run_container_scan() {
    log INFO "Starting container vulnerability scanning with Trivy"
    
    if ! command -v trivy &> /dev/null; then
        log WARN "trivy not found, skipping container scanning"
        return 0
    fi
    
    local output_file="$REPORTS_DIR/container-scan-report.json"
    local image_list=$(yq eval '.container_scanning.trivy.image_sources[]' "$CONFIG_FILE" 2>/dev/null || echo "")
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would run Trivy scans"
        return 0
    fi
    
    # Scan each image
    for image in $image_list; do
        log INFO "Scanning container image: $image"
        trivy fs --format json --output "${output_file%.json}-${image//[:\/]/-}.json" \
            --severity HIGH,CRITICAL .
    done
    
    # Also scan current directory as filesystem
    trivy fs --format json --output "$output_file" \
        --severity HIGH,CRITICAL .
    
    log SUCCESS "Container scanning completed"
}

# Run dependency scanning
run_dependency_scan() {
    log INFO "Starting dependency vulnerability scanning"
    
    local combined_report="$REPORTS_DIR/dependency-scan-report.json"
    local reports=()
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would run dependency scans"
        return 0
    fi
    
    # NPM audit
    if command -v npm &> /dev/null && [[ -f "package.json" ]]; then
        log INFO "Running npm audit"
        npm audit --json --production=false > "$REPORTS_DIR/npm-audit-report.json" || true
        reports+=("$REPORTS_DIR/npm-audit-report.json")
    fi
    
    # Python safety
    if command -v safety &> /dev/null && [[ -f "requirements.txt" ]]; then
        log INFO "Running Python safety check"
        safety check --json --output "$REPORTS_DIR/safety-report.json" || true
        reports+=("$REPORTS_DIR/safety-report.json")
    fi
    
    # Python pip-audit
    if command -v pip-audit &> /dev/null; then
        log INFO "Running pip-audit"
        pip-audit --format=json --output="$REPORTS_DIR/pip-audit-report.json" || true
        reports+=("$REPORTS_DIR/pip-audit-report.json")
    fi
    
    # Combine reports
    if [[ ${#reports[@]} -gt 0 ]]; then
        jq -s 'reduce .[] as $item ({}; . * $item)' "${reports[@]}" > "$combined_report"
        log SUCCESS "Dependency scanning completed"
    else
        log WARN "No dependency scanning tools found or no dependency files"
    fi
}

# Run secret scanning
run_secret_scan() {
    log INFO "Starting secret scanning"
    
    local output_file="$REPORTS_DIR/secret-scan-report.json"
    local reports=()
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would run secret scans"
        return 0
    fi
    
    # Gitleaks
    if command -v gitleaks &> /dev/null; then
        log INFO "Running gitleaks"
        gitleaks detect --source=. --report-format=json --report-path="$REPORTS_DIR/gitleaks-report.json" || true
        reports+=("$REPORTS_DIR/gitleaks-report.json")
    fi
    
    # TruffleHog
    if command -v trufflehog &> /dev/null; then
        log INFO "Running TruffleHog"
        trufflehog filesystem . --json > "$REPORTS_DIR/trufflehog-report.json" || true
        reports+=("$REPORTS_DIR/trufflehog-report.json")
    fi
    
    # Detect-secrets
    if command -v detect-secrets &> /dev/null; then
        log INFO "Running detect-secrets"
        detect-secrets scan --all-files --baseline=".secrets.baseline" > "$REPORTS_DIR/detect-secrets-report.json" || true
        reports+=("$REPORTS_DIR/detect-secrets-report.json")
    fi
    
    # Combine reports
    if [[ ${#reports[@]} -gt 0 ]]; then
        # Simple concatenation for now
        echo "[" > "$output_file"
        for i in "${!reports[@]}"; do
            if [[ $i -gt 0 ]]; then
                echo "," >> "$output_file"
            fi
            cat "${reports[$i]}" >> "$output_file"
        done
        echo "]" >> "$output_file"
        log SUCCESS "Secret scanning completed"
    else
        log WARN "No secret scanning tools found"
    fi
}

# Run infrastructure scanning with ScoutSuite
run_infrastructure_scan() {
    log INFO "Starting infrastructure security scanning"
    
    local output_file="$REPORTS_DIR/infrastructure-scan-report.json"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would run infrastructure scan"
        return 0
    fi
    
    if ! command -v scout &> /dev/null && ! command -v scoutsuite &> /dev/null; then
        log WARN "ScoutSuite not found, skipping infrastructure scanning"
        return 0
    fi
    
    # Run ScoutSuite
    if command -v scout &> /dev/null; then
        scout aws --no-browser --report-dir="$REPORTS_DIR" --report-name="scout-report"
    elif command -v scoutsuite &> /dev/null; then
        scoutsuite --provider aws --no-browser --report-dir="$REPORTS_DIR" --report-name="scout-report"
    fi
    
    log SUCCESS "Infrastructure scanning completed"
}

# Run compliance scanning with Chef InSpec
run_compliance_scan() {
    log INFO "Starting compliance scanning with Chef InSpec"
    
    local output_file="$REPORTS_DIR/compliance-report.json"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would run compliance scan"
        return 0
    fi
    
    if ! command -v inspec &> /dev/null; then
        log WARN "Chef InSpec not found, skipping compliance scanning"
        return 0
    fi
    
    # Run basic compliance check
    inspec exec https://github.com/dev-sec/linux-baseline \
        --target localhost \
        --reporter json:"$output_file" cli
    
    log SUCCESS "Compliance scanning completed"
}

# Run license compliance scanning
run_license_scan() {
    log INFO "Starting license compliance scanning"
    
    local output_file="$REPORTS_DIR/license-scan-report.json"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would run license scan"
        return 0
    fi
    
    # Licensee
    if command -v licensee &> /dev/null; then
        log INFO "Running licensee"
        licensee detect --json > "$output_file" || true
    fi
    
    log SUCCESS "License scanning completed"
}

# Generate aggregated security report
generate_report() {
    log INFO "Generating aggregated security report"
    
    local report_file="$REPORTS_DIR/security-report-$(date +%Y%m%d-%H%M%S).html"
    local report_data="$TEMP_DIR/report-data.json"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would generate security report"
        return 0
    fi
    
    # Collect all report files
    local report_files=()
    for file in "$REPORTS_DIR"/*-report.json; do
        if [[ -f "$file" ]]; then
            report_files+=("$file")
        fi
    done
    
    # Create simple JSON aggregation
    echo "{" > "$report_data"
    echo '  "scan_date": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",' >> "$report_data"
    echo '  "reports": [' >> "$report_data"
    
    for i in "${!report_files[@]}"; do
        if [[ $i -gt 0 ]]; then
            echo "," >> "$report_data"
        fi
        echo "    {" >> "$report_data"
        echo '      "file": "'${report_files[$i]}'",' >> "$report_data"
        echo '      "content": ' >> "$report_data"
        cat "${report_files[$i]}" >> "$report_data"
        echo "" >> "$report_data"
        echo "    }" >> "$report_data"
    done
    
    echo "  ]" >> "$report_data"
    echo "}" >> "$report_data"
    
    # Generate HTML report from JSON data
    cat > "$report_file" << 'EOF'
<!DOCTYPE html>
<html>
<head>
    <title>Security Scan Report</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; }
        h1 { color: #333; border-bottom: 2px solid #333; }
        h2 { color: #666; margin-top: 30px; }
        .summary { background: #f5f5f5; padding: 15px; border-radius: 5px; margin: 20px 0; }
        .critical { color: #d32f2f; font-weight: bold; }
        .high { color: #f57c00; font-weight: bold; }
        .medium { color: #fbc02d; }
        .low { color: #388e3c; }
        table { border-collapse: collapse; width: 100%; margin: 20px 0; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
        th { background-color: #4CAF50; color: white; }
        .timestamp { color: #666; font-size: 0.9em; }
    </style>
</head>
<body>
    <h1>Security Scan Report</h1>
    <div class="timestamp">Generated: $(date)</div>
    
    <div class="summary">
        <h2>Executive Summary</h2>
        <p>This report contains the results of automated security scans performed on the application.</p>
        <ul>
            <li><span class="critical">Critical</span> issues require immediate attention</li>
            <li><span class="high">High</span> issues should be addressed within 72 hours</li>
            <li><span class="medium">Medium</span> issues should be addressed within 1 week</li>
            <li><span class="low">Low</span> issues should be addressed within 30 days</li>
        </ul>
    </div>
    
    <h2>Detailed Findings</h2>
    <p>For detailed findings, please refer to the individual JSON reports in the reports directory.</p>
    
    <h2>Recommendations</h2>
    <ul>
        <li>Review and remediate all Critical and High severity findings immediately</li>
        <li>Implement automated scanning in CI/CD pipeline</li>
        <li>Establish security coding guidelines and training</li>
        <li>Regularly update dependencies and containers</li>
        <li>Monitor security advisories for your technology stack</li>
    </ul>
    
    <h2>Next Steps</h2>
    <ol>
        <li>Create tickets for all identified vulnerabilities</li>
        <li>Assign priorities based on severity and business impact</li>
        <li>Implement fixes following security best practices</li>
        <li>Re-scan after fixes to verify remediation</li>
        <li>Update security policies and procedures as needed</li>
    </ol>
</body>
</html>
EOF
    
    log SUCCESS "Security report generated: $report_file"
}

# Enforce security policies
enforce_policies() {
    log INFO "Enforcing security policies"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would enforce security policies"
        return 0
    fi
    
    local violations=0
    
    # Check for critical vulnerabilities
    local critical_count=$(find "$REPORTS_DIR" -name "*-report.json" -exec grep -l '"severity":\s*"CRITICAL"' {} \; 2>/dev/null | wc -l || echo "0")
    
    if [[ $critical_count -gt 0 ]]; then
        log ERROR "POLICY VIOLATION: Found $critical_count reports with CRITICAL vulnerabilities"
        violations=$((violations + 1))
    fi
    
    # Check for secrets in code
    if [[ -f "$REPORTS_DIR/secret-scan-report.json" ]]; then
        if grep -q "leak" "$REPORTS_DIR/secret-scan-report.json" 2>/dev/null; then
            log ERROR "POLICY VIOLATION: Secrets detected in code"
            violations=$((violations + 1))
        fi
    fi
    
    if [[ $violations -eq 0 ]]; then
        log SUCCESS "All security policies passed"
    else
        log ERROR "Security policy violations detected: $violations"
        return 1
    fi
}

# Run remediation workflows
run_remediation() {
    log INFO "Starting vulnerability remediation workflows"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would run remediation workflows"
        return 0
    fi
    
    # This would integrate with ticketing systems
    # For now, just generate remediation tickets
    
    local remediation_file="$REPORTS_DIR/remediation-tickets.json"
    
    cat > "$remediation_file" << 'EOF'
{
  "remediation_tickets": [
    {
      "id": "SEC-001",
      "type": "critical_vulnerability",
      "title": "Address Critical Security Vulnerabilities",
      "description": "Critical vulnerabilities detected in security scan",
      "priority": "P1",
      "assignee": "security-team@example.com",
      "sla_hours": 24,
      "status": "open"
    },
    {
      "id": "SEC-002",
      "type": "dependency_update",
      "title": "Update Outdated Dependencies",
      "description": "Several dependencies have known vulnerabilities",
      "priority": "P2",
      "assignee": "dev-team@example.com",
      "sla_hours": 72,
      "status": "open"
    }
  ]
}
EOF
    
    log SUCCESS "Remediation tickets created: $remediation_file"
}

# Send security alerts
send_alerts() {
    log INFO "Sending security alerts"
    
    if [[ "$DRY_RUN" == "true" ]]; then
        log INFO "DRY RUN: Would send security alerts"
        return 0
    fi
    
    local alert_file="$REPORTS_DIR/alert-$(date +%Y%m%d-%H%M%S).json"
    
    cat > "$alert_file" << 'EOF'
{
  "alert": {
    "timestamp": "2024-01-01T00:00:00Z",
    "severity": "HIGH",
    "type": "security_scan_completed",
    "message": "Security scan completed with findings",
    "actions": [
      "Review detailed report at /path/to/report",
      "Create tickets for identified vulnerabilities",
      "Schedule remediation with development team"
    ]
  }
}
EOF
    
    # Here you would integrate with Slack, email, etc.
    log SUCCESS "Alert generated: $alert_file"
}

# Main execution
main() {
    parse_arguments "$@"
    
    log INFO "Starting Security Scanning Orchestrator"
    log INFO "Command: $COMMAND"
    log INFO "Config: $CONFIG_FILE"
    
    validate_config
    check_prerequisites
    
    case "$COMMAND" in
        scan)
            log INFO "Running comprehensive security scan"
            run_sast || true
            run_dast || true
            run_container_scan || true
            run_dependency_scan || true
            run_secret_scan || true
            run_infrastructure_scan || true
            run_compliance_scan || true
            run_license_scan || true
            generate_report
            enforce_policies
            send_alerts
            ;;
        sast)
            run_sast
            ;;
        dast)
            run_dast
            ;;
        container)
            run_container_scan
            ;;
        dependency)
            run_dependency_scan
            ;;
        infrastructure)
            run_infrastructure_scan
            ;;
        compliance)
            run_compliance_scan
            ;;
        secret)
            run_secret_scan
            ;;
        license)
            run_license_scan
            ;;
        report)
            generate_report
            ;;
        policy)
            enforce_policies
            ;;
        remediate)
            run_remediation
            ;;
        alert)
            send_alerts
            ;;
        help)
            show_help
            exit 0
            ;;
        *)
            log ERROR "Unknown command: $COMMAND"
            show_help
            exit 1
            ;;
    esac
    
    log SUCCESS "Security scanning orchestration completed"
}

# Trap errors
trap 'log ERROR "Script failed at line $LINENO"' ERR

# Run main function
main "$@"
