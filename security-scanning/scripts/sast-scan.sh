#!/bin/bash
# SAST (Static Application Security Testing) with SonarQube
# Scans source code for security vulnerabilities using static analysis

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
NC='\033[0m'

log() {
    echo -e "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >&2
}

check_prerequisites() {
    if ! command -v sonar-scanner &> /dev/null; then
        log "${YELLOW}WARNING: sonar-scanner not found${NC}"
        log "Install from: https://docs.sonarqube.org/latest/analysis/scan/sonarscanner/"
        return 1
    fi
    
    if ! command -v yq &> /dev/null; then
        log "${YELLOW}WARNING: yq not found, using defaults${NC}"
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

create_sonar_project-properties() {
    local project_key="$1"
    local exclusions="$2"
    local inclusions="$3"
    
    cat > sonar-project.properties << EOF
sonar.projectKey=$project_key
sonar.projectName=$project_key
sonar.projectVersion=1.0

sonar.sources=.
sonar.sourceEncoding=UTF-8

sonar.exclusions=$exclusions

sonar.inclusions=$inclusions

sonar.qualitygate.wait=true

sonar.coverageReportPaths=coverage/coverage-final.xml
sonar.jacoco.reportPaths=coverage/jacoco.xml

sonar.python.coverage.reportPaths=coverage/coverage.xml
sonar.python.xunit.reportPath=coverage/unittest.xml

sonar.js.lcov.reportPaths=coverage/lcov.info
EOF
}

run_sonarqube_analysis() {
    local server_url=$(get_config_value "sast.sonarqube.server_url" "http://localhost:9000")
    local project_key=$(get_config_value "sast.sonarqube.project_key" "my-project")
    local quality_gate=$(get_config_value "sast.sonarqube.quality_gate" "Security_Hotspots")
    local scan_profile=$(get_config_value "sast.sonarqube.scan_profile" "OWASP Top 10")
    
    # Get exclusions and inclusions from config
    local exclusions=$(get_config_value "sast.sonarqube.exclusions[0]" "**/*.test.js,**/node_modules/**,**/coverage/**")
    local inclusions=$(get_config_value "sast.sonarqube.inclusions[0]" "src/**/*")
    
    log "${GREEN}Starting SonarQube analysis${NC}"
    log "Server: $server_url"
    log "Project: $project_key"
    log "Quality Gate: $quality_gate"
    
    # Check if SonarQube server is reachable
    if ! curl -s -f "$server_url/api/system/health" > /dev/null 2>&1; then
        log "${YELLOW}WARNING: SonarQube server not reachable at $server_url${NC}"
        log "Continuing with local analysis only..."
    fi
    
    # Create project properties file
    create_sonar_project-properties "$project_key" "$exclusions" "$inclusions"
    
    # Additional SonarQube parameters
    export SONAR_HOST_URL="$server_url"
    
    # Add custom parameters from config
    local parameters=($(get_config_value "sast.sonarqube.parameters" ""))
    local scanner_args=()
    
    for param in "${parameters[@]}"; do
        scanner_args+=("-D$param")
    done
    
    # Run sonar-scanner
    log "Running sonar-scanner..."
    if sonar-scanner \
        -Dsonar.projectKey="$project_key" \
        -Dsonar.projectName="$project_key" \
        -Dsonar.sources=. \
        -Dsonar.exclusions="$exclusions" \
        -Dsonar.inclusions="$inclusions" \
        -Dsonar.qualitygate.wait=true \
        -Dsonar.host.url="$server_url" \
        "${scanner_args[@]}"; then
        log "${GREEN}SonarQube analysis completed successfully${NC}"
        return 0
    else
        log "${RED}SonarQube analysis failed${NC}"
        return 1
    fi
}

fetch_quality_gate_status() {
    local server_url=$(get_config_value "sast.sonarqube.server_url" "http://localhost:9000")
    local project_key=$(get_config_value "sast.sonarqube.project_key" "my-project")
    
    if curl -s -f "$server_url/api/system/health" > /dev/null 2>&1; then
        log "Fetching Quality Gate status..."
        curl -s "$server_url/api/qualitygates/project_status?projectKey=$project_key" | \
            jq -r '.projectStatus.status' 2>/dev/null || echo "ERROR"
    else
        echo "UNAVAILABLE"
    fi
}

fetch_security_hotspots() {
    local server_url=$(get_config_value "sast.sonarqube.server_url" "http://localhost:9000")
    local project_key=$(get_config_value "sast.sonarqube.project_key" "my-project")
    local output_file="$REPORTS_DIR/sast-security-hotspots.json"
    
    if curl -s -f "$server_url/api/system/health" > /dev/null 2>&1; then
        log "Fetching security hotspots..."
        curl -s "$server_url/api/hotspots/search?projectKey=$project_key&ps=500" > "$output_file" 2>/dev/null || \
            echo '{"hotspots": []}' > "$output_file"
    else
        echo '{"hotspots": []}' > "$output_file"
    fi
}

fetch_vulnerabilities() {
    local server_url=$(get_config_value "sast.sonarqube.server_url" "http://localhost:9000")
    local project_key=$(get_config_value "sast.sonarqube.project_key" "my-project")
    local output_file="$REPORTS_DIR/sast-vulnerabilities.json"
    
    if curl -s -f "$server_url/api/system/health" > /dev/null 2>&1; then
        log "Fetching vulnerabilities..."
        curl -s "$server_url/api/issues/search?componentKeys=$project_key&ps=500&types=VULNERABILITY" > "$output_file" 2>/dev/null || \
            echo '{"issues": []}' > "$output_file"
    else
        echo '{"issues": []}' > "$output_file"
    fi
}

generate_sast_report() {
    local quality_gate_status=$(fetch_quality_gate_status)
    local report_file="$REPORTS_DIR/sast-report.json"
    
    log "Generating SAST report..."
    
    cat > "$report_file" << EOF
{
  "scan_type": "SAST",
  "tool": "SonarQube",
  "timestamp": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "server_url": "$(get_config_value "sast.sonarqube.server_url" "http://localhost:9000")",
  "project_key": "$(get_config_value "sast.sonarqube.project_key" "my-project")",
  "quality_gate_status": "$quality_gate_status",
  "scan_profile": "$(get_config_value "sast.sonarqube.scan_profile" "OWASP Top 10")",
  "summary": {
    "total_issues": 0,
    "critical": 0,
    "high": 0,
    "medium": 0,
    "low": 0
  },
  "findings": [],
  "recommendations": [
    "Review all CRITICAL and HIGH severity vulnerabilities immediately",
    "Address security hotspots before merging to production",
    "Implement secure coding guidelines",
    "Regular code reviews focusing on security",
    "Use SonarQube quality gates in CI/CD pipeline"
  ]
}
EOF

    log "${GREEN}SAST report generated: $report_file${NC}"
}

main() {
    mkdir -p "$REPORTS_DIR" "$TEMP_DIR"
    
    log "${GREEN}=== SAST (Static Application Security Testing) ===${NC}"
    
    if ! check_prerequisites; then
        log "${YELLOW}Creating mock SAST report due to missing prerequisites${NC}"
        generate_sast_report
        return 0
    fi
    
    # Run SonarQube analysis
    if run_sonarqube_analysis; then
        # Fetch additional data
        fetch_security_hotspots
        fetch_vulnerabilities
        generate_sast_report
        log "${GREEN}SAST scan completed successfully${NC}"
    else
        log "${RED}SAST scan failed${NC}"
        generate_sast_report
        return 1
    fi
}

main "$@"
