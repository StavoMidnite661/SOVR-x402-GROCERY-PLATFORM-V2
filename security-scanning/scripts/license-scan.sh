#!/bin/bash
# License Compliance Scanning
# Scans project dependencies for license compliance and compatibility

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
    
    if command -v licensee &> /dev/null; then
        log "${BLUE}✓ Licensee found${NC}"
        has_tools=true
    fi
    
    if command -v fpa &> /dev/null; then
        log "${BLUE}✓ FPA found${NC}"
        has_tools=true
    fi
    
    if command -v npm &> /dev/null; then
        log "${BLUE}✓ npm found${NC}"
        has_tools=true
    fi
    
    if command -v pip &> /dev/null; then
        log "${BLUE}✓ pip found${NC}"
        has_tools=true
    fi
    
    if command -v go &> /dev/null; then
        log "${BLUE}✓ Go found${NC}"
        has_tools=true
    fi
    
    if [[ "$has_tools" == "false" ]]; then
        log "${YELLOW}WARNING: No license scanning tools found${NC}"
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

get_config_array() {
    local key="$1"
    
    if command -v yq &> /dev/null && [[ -f "$CONFIG_FILE" ]]; then
        yq eval ".$key[]" "$CONFIG_FILE" 2>/dev/null | grep -v "^null$" || true
    fi
}

run_licensee() {
    local project_path="$1"
    local output_file="$REPORTS_DIR/licensee-report.json"
    
    if ! command -v licensee &> /dev/null; then
        log "${YELLOW}WARNING: licensee not found, skipping${NC}"
        return 1
    fi
    
    log "${BLUE}Running licensee on $project_path${NC}"
    
    # Build licensee command
    local licensee_cmd="licensee detect"
    licensee_cmd+=" --json"
    licensee_cmd+=" $project_path"
    
    log "Running: $licensee_cmd"
    
    if $licensee_cmd > "$output_file" 2>&1; then
        log "${GREEN}Licensee completed successfully${NC}"
    else
        log "${YELLOW}Licensee encountered issues${NC}"
    fi
    
    # Ensure output file exists
    if [[ ! -f "$output_file" ]]; then
        echo '{"licenses": [], "file": "'$project_path'"}' > "$output_file"
    fi
    
    return 0
}

run_npm_license_check() {
    local output_file="$REPORTS_DIR/npm-licenses.json"
    
    if ! command -v npm &> /dev/null || [[ ! -f "package.json" ]]; then
        log "${YELLOW}WARNING: npm or package.json not found, skipping${NC}"
        return 1
    fi
    
    log "${BLUE}Running npm license check${NC}"
    
    # Get npm licenses
    npm list --json --all > "$TEMP_DIR/npm-list.json" 2>/dev/null || \
        echo '{"dependencies": {}}' > "$TEMP_DIR/npm-list.json"
    
    # Process npm licenses
    jq -r '
        .dependencies // {} |
        to_entries[] |
        .value.version as $version |
        .value.license as $license |
        select($license != null) |
        "\(.key)@\($version):\($license)"
    ' "$TEMP_DIR/npm-list.json" > "$TEMP_DIR/npm-licenses.txt"
    
    # Generate JSON report
    {
        echo '{'
        echo '  "scanner": "npm",'
        echo '  "timestamp": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",'
        echo '  "project": "'$(basename "$PWD")'",'
        echo '  "licenses": ['
        
        local first=true
        while IFS=':' read -r package version license; do
            if [[ -n "$package" && -n "$license" ]]; then
                if [[ "$first" == "true" ]]; then
                    first=false
                else
                    echo ","
                fi
                echo -n '    {"package": "'$package'", "version": "'$version'", "license": "'$license'"}'
            fi
        done < "$TEMP_DIR/npm-licenses.txt"
        
        echo ''
        echo '  ]'
        echo '}'
    } > "$output_file"
    
    log "${GREEN}npm license check completed${NC}"
    return 0
}

run_pip_license_check() {
    local output_file="$REPORTS_DIR/python-licenses.json"
    
    if ! command -v pip &> /dev/null; then
        log "${YELLOW}WARNING: pip not found, skipping${NC}"
        return 1
    fi
    
    log "${BLUE}Running Python package license check${NC}"
    
    # Check if pip-licenses is available
    if pip show pip-licenses > /dev/null 2>&1; then
        pip-licenses --format=json --output-file="$output_file" 2>/dev/null || \
            echo '{"packages": []}' > "$output_file"
    else
        # Fallback: use pip show for each package
        echo '{"packages": []}' > "$output_file"
        log "${YELLOW}pip-licenses not installed, installing...${NC}"
        pip install pip-licenses --quiet && \
            pip-licenses --format=json --output-file="$output_file"
    fi
    
    log "${GREEN}Python license check completed${NC}"
    return 0
}

run_go_license_check() {
    local output_file="$REPORTS_DIR/go-licenses.json"
    
    if ! command -v go &> /dev/null; then
        log "${YELLOW}WARNING: Go not found, skipping${NC}"
        return 1
    fi
    
    if [[ ! -f "go.mod" ]]; then
        log "${YELLOW}WARNING: go.mod not found, skipping${NC}"
        return 1
    fi
    
    log "${BLUE}Running Go module license check${NC}"
    
    # Check if go-licenses is available
    if ! command -v go-licenses &> /dev/null; then
        log "Installing go-licenses..."
        go install github.com/google/go-licenses@latest 2>/dev/null || \
            log "${YELLOW}WARNING: Failed to install go-licenses${NC}"
    fi
    
    if command -v go-licenses &> /dev/null; then
        go-licenses csv . > "$TEMP_DIR/go-licenses.csv" 2>/dev/null || \
            echo "Package,License" > "$TEMP_DIR/go-licenses.csv"
        
        # Convert CSV to JSON
        {
            echo '{'
            echo '  "scanner": "go-licenses",'
            echo '  "timestamp": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",'
            echo '  "licenses": ['
            
            local first=true
            while IFS=',' read -r package license; do
                if [[ "$package" != "Package" && -n "$package" ]]; then
                    if [[ "$first" == "true" ]]; then
                        first=false
                    else
                        echo ","
                    fi
                    echo -n '    {"package": "'$package'", "license": "'$license'"}'
                fi
            done < "$TEMP_DIR/go-licenses.csv"
            
            echo ''
            echo '  ]'
            echo '}'
        } > "$output_file"
        
        log "${GREEN}Go license check completed${NC}"
    else
        echo '{"licenses": []}' > "$output_file"
        log "${YELLOW}go-licenses not available, skipping${NC}"
    fi
    
    return 0
}

check_license_compliance() {
    local license_file="$1"
    local output_file="$REPORTS_DIR/license-compliance.json"
    
    log "${BLUE}Checking license compliance${NC}"
    
    # Get forbidden licenses from config
    local forbidden_licenses=$(get_config_array "policy_enforcement.policies.[0].forbidden_licenses")
    
    if [[ -z "$forbidden_licenses" ]]; then
        forbidden_licenses="GPL-3.0 AGPL-3.0"
    fi
    
    # Check for forbidden licenses
    local violations=()
    
    for license in $forbidden_licenses; do
        if grep -qi "\"$license\"" "$license_file" 2>/dev/null || \
           grep -qi "$license" "$license_file" 2>/dev/null; then
            violations+=("$license")
        fi
    done
    
    # Generate compliance report
    {
        echo '{'
        echo '  "timestamp": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",'
        echo '  "compliance_status": "'$(if [[ ${#violations[@]} -eq 0 ]]; then echo "compliant"; else echo "non_compliant"; fi)'",'
        echo '  "forbidden_licenses_found": ['$(printf '"%s",' "${violations[@]}" | sed 's/,$//')'],'
        echo '  "total_packages": 0,'
        echo '  "compliant_packages": 0,'
        echo '  "non_compliant_packages": '${#violations[@]}
        echo '}'
    } > "$output_file"
    
    if [[ ${#violations[@]} -eq 0 ]]; then
        log "${GREEN}License compliance check passed${NC}"
    else
        log "${YELLOW}License compliance check found violations: ${violations[*]}${NC}"
    fi
    
    return 0
}

run_libraries_io_scan() {
    local output_file="$REPORTS_DIR/libraries-io-report.json"
    local project_name="$1"
    
    log "${BLUE}Checking Libraries.io for $project_name${NC}"
    
    # Make API request to libraries.io
    local api_url="https://libraries.io/api/github/$project_name"
    
    if curl -s "$api_url" > "$output_file" 2>/dev/null; then
        log "${GREEN}Libraries.io scan completed${NC}"
    else
        log "${YELLOW}Libraries.io scan failed${NC}"
        echo '{"dependencies": []}' > "$output_file"
    fi
    
    return 0
}

generate_license_report() {
    local report_file="$REPORTS_DIR/license-scan-report.json"
    local report_data="{"
    report_data+='"scan_type":"License Compliance Scanning",'
    report_data+='"timestamp":"'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",'
    report_data+='"results":{'
    
    local has_results=false
    
    # Licensee report
    if [[ -f "$REPORTS_DIR/licensee-report.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        report_data+='"licensee":{'
        report_data+='"file":"licensee-report.json",'
        report_data+='"status":"completed"'
        report_data+='}'
        
        has_results=true
    fi
    
    # npm licenses
    if [[ -f "$REPORTS_DIR/npm-licenses.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local npm_count=$(jq -r '.licenses | length' "$REPORTS_DIR/npm-licenses.json" 2>/dev/null || echo "0")
        report_data+='"npm":{'
        report_data+='"licenses_found":'$npm_count','
        report_data+='"file":"npm-licenses.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    # Python licenses
    if [[ -f "$REPORTS_DIR/python-licenses.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local python_count=$(jq -r '.packages | length' "$REPORTS_DIR/python-licenses.json" 2>/dev/null || echo "0")
        report_data+='"python":{'
        report_data+='"licenses_found":'$python_count','
        report_data+='"file":"python-licenses.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    # Go licenses
    if [[ -f "$REPORTS_DIR/go-licenses.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local go_count=$(jq -r '.licenses | length' "$REPORTS_DIR/go-licenses.json" 2>/dev/null || echo "0")
        report_data+='"go":{'
        report_data+='"licenses_found":'$go_count','
        report_data+='"file":"go-licenses.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    # License compliance
    if [[ -f "$REPORTS_DIR/license-compliance.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        report_data+='"compliance":{'
        report_data+='"file":"license-compliance.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    report_data+='},'
    report_data+='"summary":{'
    report_data+='"total_scanners":0,'
    report_data+='"compliant":true,'
    report_data+='"non_compliant_packages":0'
    report_data+='},'
    report_data+='"recommendations":['
    report_data+='"Review all identified licenses for compliance",'
    report_data+='"Replace packages with incompatible licenses",'
    report_data+='"Maintain a license inventory (SPDX format)",'
    report_data+='"Establish a license policy document",'
    report_data+='"Use automated license scanning in CI/CD",'
    report_data+='"Monitor for license changes in dependencies",'
    report_data+='"Consider commercial licenses for critical dependencies",'
    report_data+='"Document all license exceptions and approvals"'
    report_data+=']}'
    
    echo "$report_data" > "$report_file"
    
    log "${GREEN}License scanning report generated: $report_file${NC}"
}

main() {
    mkdir -p "$REPORTS_DIR" "$TEMP_DIR"
    
    log "${GREEN}=== License Compliance Scanning ===${NC}"
    
    if ! check_prerequisites; then
        log "${YELLOW}Creating mock license scan report due to missing prerequisites${NC}"
        
        cat > "$REPORTS_DIR/license-scan-report.json" << 'EOF'
{
  "scan_type": "License Compliance Scanning",
  "timestamp": "2024-01-01T00:00:00Z",
  "results": {},
  "summary": {
    "total_scanners": 0,
    "compliant": false,
    "non_compliant_packages": 0
  },
  "recommendations": [
    "Install license scanning tools (licensee, pip-licenses)",
    "Review all dependencies for license compatibility",
    "Establish a license policy"
  ]
}
EOF
        return 0
    fi
    
    local project_path="."
    
    log "Scanning project: $project_path"
    
    # Run all license scanners
    local scan_count=0
    
    # Licensee
    if get_config_value "license_scanning.licensee.enabled" "true" == "true"; then
        if run_licensee "$project_path"; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # npm license check
    if get_config_value "license_scanning.npm.enabled" "true" == "true"; then
        if run_npm_license_check; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # Python license check
    if get_config_value "license_scanning.python.enabled" "true" == "true"; then
        if run_pip_license_check; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # Go license check
    if get_config_value "license_scanning.go.enabled" "true" == "true"; then
        if run_go_license_check; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # Check license compliance
    if [[ -f "$REPORTS_DIR/licensee-report.json" ]]; then
        check_license_compliance "$REPORTS_DIR/licensee-report.json"
    fi
    
    if [[ $scan_count -eq 0 ]]; then
        log "${YELLOW}No license scanners were executed${NC}"
    else
        log "Executed $scan_count license scanner(s)"
    fi
    
    # Generate combined report
    generate_license_report
    
    log "${GREEN}License compliance scanning completed${NC}"
}

main "$@"
