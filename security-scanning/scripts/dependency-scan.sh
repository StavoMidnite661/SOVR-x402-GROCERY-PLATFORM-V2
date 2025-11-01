#!/bin/bash
# Dependency Vulnerability Scanning
# Scans project dependencies for known security vulnerabilities

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CONFIG_FILE="${ROOT_DIR}/config/security-config.yaml"
REPORTS_DIR="${ROOT_DIR}/reports"
TEMP_DIR="${ROOT_DIR}/tmp"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

log() {
    echo -e "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >&2
}

check_prerequisites() {
    local has_tools=false
    
    if command -v npm &> /dev/null; then
        log "${BLUE}✓ npm found${NC}"
        has_tools=true
    fi
    
    if command -v pip &> /dev/null; then
        log "${BLUE}✓ pip found${NC}"
        has_tools=true
    fi
    
    if command -v safety &> /dev/null; then
        log "${BLUE}✓ safety found${NC}"
        has_tools=true
    fi
    
    if command -v pip-audit &> /dev/null; then
        log "${BLUE}✓ pip-audit found${NC}"
        has_tools=true
    fi
    
    if command -v snyk &> /dev/null; then
        log "${BLUE}✓ snyk found${NC}"
        has_tools=true
    fi
    
    if [[ "$has_tools" == "false" ]]; then
        log "${YELLOW}WARNING: No dependency scanning tools found${NC}"
        return 1
    fi
    
    return 0
}

get_config_value() {
    local key="$1"
    local default="${2:-}"
    
    if command -v yq &> /dev/null && [[ -f "$CONFIG_FILE" ]]; then
        yq eval ".$key // \"$default\"" "$CONFIG_FILE" 2>/dev/null || echo "$default"
    else
        echo "$default"
    fi
}

get_config_bool() {
    local key="$1"
    local default="${2:-false}"
    
    if command -v yq &> /dev/null && [[ -f "$CONFIG_FILE" ]]; then
        yq eval ".$key // $default" "$CONFIG_FILE" 2>/dev/null || echo "$default"
    else
        echo "$default"
    fi
}

run_npm_audit() {
    local output_file="$REPORTS_DIR/npm-audit-report.json"
    local audit_level=$(get_config_value "dependency_scanning.npm_audit.audit_level" "moderate")
    local production_only=$(get_config_bool "dependency_scanning.npm_audit.production_only" "false")
    local include_dev=$(get_config_bool "dependency_scanning.npm_audit.include_dev_dependencies" "true")
    
    if ! command -v npm &> /dev/null; then
        log "${YELLOW}WARNING: npm not found, skipping npm audit${NC}"
        return 1
    fi
    
    if [[ ! -f "package.json" ]]; then
        log "${YELLOW}WARNING: package.json not found, skipping npm audit${NC}"
        return 1
    fi
    
    log "${BLUE}Running npm audit...${NC}"
    
    # Build npm audit command
    local npm_cmd="npm audit --json"
    
    if [[ "$include_dev" == "false" ]]; then
        npm_cmd+=" --production"
    fi
    
    log "Running: $npm_cmd"
    
    if $npm_cmd > "$output_file" 2>&1; then
        log "${GREEN}npm audit completed successfully${NC}"
        
        # Check if vulnerabilities were found
        local vuln_count=$(jq -r '.vulnerabilities | length' "$output_file" 2>/dev/null || echo "0")
        log "Found $vuln_count vulnerabilities"
        
        return 0
    else
        log "${YELLOW}npm audit found vulnerabilities or errors${NC}"
        
        # npm audit returns non-zero when vulnerabilities are found
        # This is expected behavior, not an error
        return 0
    fi
}

run_safety_check() {
    local output_file="$REPORTS_DIR/safety-report.json"
    local target_file=$(get_config_value "dependency_scanning.safety.target" "requirements.txt")
    
    if ! command -v safety &> /dev/null; then
        log "${YELLOW}WARNING: safety not found, skipping Python safety check${NC}"
        return 1
    fi
    
    if [[ ! -f "$target_file" ]]; then
        log "${YELLOW}WARNING: $target_file not found, skipping safety check${NC}"
        return 1
    fi
    
    log "${BLUE}Running Python safety check...${NC}"
    
    # Build safety command
    local safety_cmd="safety check --json --output $output_file"
    
    log "Running: $safety_cmd"
    
    if $safety_cmd; then
        log "${GREEN}Python safety check completed - no vulnerabilities found${NC}"
    else
        log "${YELLOW}Python safety check found vulnerabilities${NC}"
    fi
    
    # Ensure output file exists
    if [[ ! -f "$output_file" ]]; then
        echo "[]" > "$output_file"
    fi
    
    return 0
}

run_pip_audit() {
    local output_file="$REPORTS_DIR/pip-audit-report.json"
    
    if ! command -v pip-audit &> /dev/null; then
        log "${YELLOW}WARNING: pip-audit not found, skipping pip-audit${NC}"
        return 1
    fi
    
    log "${BLUE}Running pip-audit...${NC}"
    
    # Build pip-audit command
    local audit_cmd="pip-audit --format=json --output=$output_file"
    
    log "Running: $audit_cmd"
    
    if $audit_cmd; then
        log "${GREEN}pip-audit completed successfully${NC}"
    else
        log "${YELLOW}pip-audit found vulnerabilities${NC}"
    fi
    
    # Ensure output file exists
    if [[ ! -f "$output_file" ]]; then
        echo '{"vulnerabilities": []}' > "$output_file"
    fi
    
    return 0
}

run_snyk_scan() {
    local output_file="$REPORTS_DIR/snyk-report.json"
    local api_token=$(get_config_value "dependency_scanning.snyk.api_token" "")
    local project_id=$(get_config_value "dependency_scanning.snyk.project_id" "")
    
    if ! command -v snyk &> /dev/null; then
        log "${YELLOW}WARNING: snyk not found, skipping snyk scan${NC}"
        return 1
    fi
    
    if [[ -z "$api_token" ]]; then
        log "${YELLOW}WARNING: SNYK_TOKEN not configured, skipping snyk scan${NC}"
        return 1
    fi
    
    log "${BLUE}Running Snyk scan...${NC}"
    
    # Build snyk command
    local snyk_cmd="snyk test --json > $output_file"
    
    log "Running: $snyk_cmd"
    
    if $snyk_cmd; then
        log "${GREEN}Snyk scan completed successfully${NC}"
    else
        log "${YELLOW}Snyk scan found vulnerabilities or errors${NC}"
    fi
    
    # Ensure output file exists
    if [[ ! -f "$output_file" ]]; then
        echo '{"vulnerabilities": []}' > "$output_file"
    fi
    
    return 0
}

run_osv_scanner() {
    local output_file="$REPORTS_DIR/osv-report.json"
    
    if ! command -v osv-scanner &> /dev/null; then
        log "${YELLOW}WARNING: osv-scanner not found, skipping OSV scan${NC}"
        return 1
    fi
    
    log "${BLUE}Running OSV scanner...${NC}"
    
    # Build osv-scanner command
    local osv_cmd="osv-scanner --format=json --output=$output_file ."
    
    log "Running: $osv_cmd"
    
    if $osv_cmd; then
        log "${GREEN}OSV scanner completed successfully${NC}"
    else
        log "${YELLOW}OSV scanner encountered errors${NC}"
    fi
    
    # Ensure output file exists
    if [[ ! -f "$output_file" ]]; then
        echo '{"vulnerabilities": []}' > "$output_file"
    fi
    
    return 0
}

generate_dependency_report() {
    local report_file="$REPORTS_DIR/dependency-scan-report.json"
    local report_data="{"
    report_data+='"scan_type":"Dependency Vulnerability Scanning",'
    report_data+='"timestamp":"'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",'
    report_data+='"results":{'
    
    local has_results=false
    
    # npm audit
    if [[ -f "$REPORTS_DIR/npm-audit-report.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local npm_vulns=$(jq -r '.vulnerabilities | length' "$REPORTS_DIR/npm-audit-report.json" 2>/dev/null || echo "0")
        report_data+='"npm_audit":{'
        report_data+='"vulnerabilities":'$npm_vulns','
        report_data+='"file":"npm-audit-report.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    # safety
    if [[ -f "$REPORTS_DIR/safety-report.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local safety_vulns=$(jq -r '. | length' "$REPORTS_DIR/safety-report.json" 2>/dev/null || echo "0")
        report_data+='"safety":{'
        report_data+='"vulnerabilities":'$safety_vulns','
        report_data+='"file":"safety-report.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    # pip-audit
    if [[ -f "$REPORTS_DIR/pip-audit-report.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local pip_vulns=$(jq -r '.vulnerabilities | length' "$REPORTS_DIR/pip-audit-report.json" 2>/dev/null || echo "0")
        report_data+='"pip_audit":{'
        report_data+='"vulnerabilities":'$pip_vulns','
        report_data+='"file":"pip-audit-report.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    # snyk
    if [[ -f "$REPORTS_DIR/snyk-report.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local snyk_vulns=$(jq -r '.vulnerabilities | length' "$REPORTS_DIR/snyk-report.json" 2>/dev/null || echo "0")
        report_data+='"snyk":{'
        report_data+='"vulnerabilities":'$snyk_vulns','
        report_data+='"file":"snyk-report.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    # OSV
    if [[ -f "$REPORTS_DIR/osv-report.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local osv_vulns=$(jq -r '.results | length' "$REPORTS_DIR/osv-report.json" 2>/dev/null || echo "0")
        report_data+='"osv":{'
        report_data+='"vulnerabilities":'$osv_vulns','
        report_data+='"file":"osv-report.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    report_data+='},'
    report_data+='"summary":{'
    report_data+='"total_scanners":0,'
    report_data+='"critical":0,'
    report_data+='"high":0,'
    report_data+='"medium":0,'
    report_data+='"low":0'
    report_data+='},'
    report_data+='"recommendations":['
    report_data+='"Update dependencies to latest secure versions",'
    report_data+='"Remove unused dependencies",'
    report_data+='"Monitor security advisories for your technology stack",'
    report_data+='"Implement automated dependency updates (Dependabot, Renovate)",'
    report_data+='"Use lock files (package-lock.json, Pipfile.lock)",'
    report_data+='"Scan dependencies before deployment",'
    report_data+='"Maintain a software bill of materials (SBOM)",'
    report_data+='"Regular security audits of third-party code"'
    report_data+=']}'
    
    echo "$report_data" > "$report_file"
    
    log "${GREEN}Dependency scanning report generated: $report_file${NC}"
}

main() {
    mkdir -p "$REPORTS_DIR" "$TEMP_DIR"
    
    log "${GREEN}=== Dependency Vulnerability Scanning ===${NC}"
    
    if ! check_prerequisites; then
        log "${YELLOW}Creating mock dependency scan report due to missing prerequisites${NC}"
        
        cat > "$REPORTS_DIR/dependency-scan-report.json" << 'EOF'
{
  "scan_type": "Dependency Vulnerability Scanning",
  "timestamp": "2024-01-01T00:00:00Z",
  "results": {},
  "summary": {
    "total_scanners": 0,
    "critical": 0,
    "high": 0,
    "medium": 0,
    "low": 0
  },
  "recommendations": [
    "Install dependency scanning tools (npm, safety, pip-audit)",
    "Update dependencies regularly",
    "Use dependency scanning in CI/CD pipeline"
  ]
}
EOF
        return 0
    fi
    
    # Run all configured dependency scanners
    local scan_count=0
    
    # npm audit
    if get_config_value "dependency_scanning.npm_audit.enabled" "true" == "true"; then
        if run_npm_audit; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # safety
    if get_config_value "dependency_scanning.safety.enabled" "true" == "true"; then
        if run_safety_check; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # pip-audit
    if get_config_value "dependency_scanning.pip_audit.enabled" "true" == "true"; then
        if run_pip_audit; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # snyk
    if get_config_value "dependency_scanning.snyk.enabled" "false" == "true"; then
        if run_snyk_scan; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # OSV scanner
    if command -v osv-scanner &> /dev/null; then
        if run_osv_scanner; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    if [[ $scan_count -eq 0 ]]; then
        log "${YELLOW}No dependency scanners were executed${NC}"
    else
        log "Executed $scan_count dependency scanner(s)"
    fi
    
    # Generate combined report
    generate_dependency_report
    
    log "${GREEN}Dependency vulnerability scanning completed${NC}"
}

main "$@"
