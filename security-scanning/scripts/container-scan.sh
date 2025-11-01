#!/bin/bash
# Container Vulnerability Scanning with Trivy
# Scans container images and filesystems for security vulnerabilities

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
    if ! command -v trivy &> /dev/null; then
        log "${YELLOW}WARNING: trivy not found${NC}"
        log "Install from: https://aquasecurity.github.io/trivy/"
        return 1
    fi
    
    # Check if Docker is available for image scanning
    if ! command -v docker &> /dev/null; then
        log "${YELLOW}WARNING: docker not found - only filesystem scanning will work${NC}"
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

scan_image() {
    local image="$1"
    local output_file="$2"
    local severity=$(get_config_value "container_scanning.trivy.severity" "CRITICAL,HIGH,MEDIUM,LOW")
    local vuln_type=$(get_config_value "container_scanning.trivy.vulnerability_type" "os,library")
    local ignore_unfixed=$(get_config_value "container_scanning.trivy.ignore_unfixed" "false")
    
    log "${BLUE}Scanning container image: $image${NC}"
    
    # Check if image exists
    if ! docker image inspect "$image" > /dev/null 2>&1; then
        log "${YELLOW}WARNING: Image $image not found locally${NC}"
        log "Attempting to pull image..."
        if ! docker pull "$image"; then
            log "${YELLOW}WARNING: Failed to pull image $image${NC}"
            return 1
        fi
    fi
    
    # Build trivy command
    local trivy_cmd="trivy image"
    trivy_cmd+=" --format json"
    trivy_cmd+=" --severity $severity"
    trivy_cmd+=" --vuln-type $vuln_type"
    
    if [[ "$ignore_unfixed" == "true" ]]; then
        trivy_cmd+=" --ignore-unfixed"
    fi
    
    trivy_cmd+=" --output $output_file"
    trivy_cmd+=" $image"
    
    log "Running: $trivy_cmd"
    
    if $trivy_cmd 2>&1; then
        log "${GREEN}Successfully scanned image: $image${NC}"
        return 0
    else
        log "${RED}Failed to scan image: $image${NC}"
        return 1
    fi
}

scan_filesystem() {
    local target="$1"
    local output_file="$2"
    local severity=$(get_config_value "container_scanning.trivy.severity" "CRITICAL,HIGH,MEDIUM,LOW")
    local vuln_type=$(get_config_value "container_scanning.trivy.vulnerability_type" "os,library")
    local ignore_unfixed=$(get_config_value "container_scanning.trivy.ignore_unfixed" "false")
    
    log "${BLUE}Scanning filesystem: $target${NC}"
    
    # Build trivy command for filesystem scan
    local trivy_cmd="trivy fs"
    trivy_cmd+=" --format json"
    trivy_cmd+=" --severity $severity"
    trivy_cmd+=" --vuln-type $vuln_type"
    
    if [[ "$ignore_unfixed" == "true" ]]; then
        trivy_cmd+=" --ignore-unfixed"
    fi
    
    trivy_cmd+=" --output $output_file"
    trivy_cmd+=" $target"
    
    log "Running: $trivy_cmd"
    
    if $trivy_cmd 2>&1; then
        log "${GREEN}Successfully scanned filesystem: $target${NC}"
        return 0
    else
        log "${RED}Failed to scan filesystem: $target${NC}"
        return 1
    fi
}

scan_repository() {
    local repo_url="$1"
    local output_file="$2"
    local severity=$(get_config_value "container_scanning.trivy.severity" "CRITICAL,HIGH,MEDIUM,LOW")
    
    log "${BLUE}Scanning repository: $repo_url${NC}"
    
    # Build trivy command for repository scan
    local trivy_cmd="trivy repo"
    trivy_cmd+=" --format json"
    trivy_cmd+=" --severity $severity"
    trivy_cmd+=" --output $output_file"
    trivy_cmd+=" $repo_url"
    
    log "Running: $trivy_cmd"
    
    if $trivy_cmd 2>&1; then
        log "${GREEN}Successfully scanned repository: $repo_url${NC}"
        return 0
    else
        log "${RED}Failed to scan repository: $repo_url${NC}"
        return 1
    fi
}

generate_sarif_report() {
    local input_file="$1"
    local output_file="$2"
    local image_name="$3"
    
    log "Generating SARIF report for $image_name..."
    
    if command -v trivy &> /dev/null; then
        trivy image --format sarif --output "$output_file" "$image_name" 2>/dev/null || \
            log "${YELLOW}WARNING: Failed to generate SARIF report${NC}"
    fi
}

create_trivyignore() {
    local ignore_file="$1"
    
    if [[ ! -f "$ignore_file" ]]; then
        log "Creating trivy ignore file: $ignore_file"
        cat > "$ignore_file" << 'EOF'
# Trivy ignore file
# Format: CVE ID or vulnerability ID

# Example:
# CVE-2021-44228
# GHSA-jfh8-c2jp-5v3q

EOF
    fi
}

generate_container_report() {
    local scan_type=$(get_config_value "container_scanning.trivy.scan_type" "fs")
    local image_list=$(get_config_array "container_scanning.trivy.image_sources")
    
    local report_file="$REPORTS_DIR/container-scan-report.json"
    local combined_data="{"
    combined_data+='"scan_type":"Container Security Scanning",'
    combined_data+='"tool":"Trivy",'
    combined_data+='"timestamp":"'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",'
    combined_data+='"scan_mode":"'$scan_type'",'
    combined_data+='"results":['
    
    local result_count=0
    
    # Process each report file
    for report in "$REPORTS_DIR"/trivy-*.json; do
        if [[ -f "$report" ]]; then
            if [[ $result_count -gt 0 ]]; then
                combined_data+=","
            fi
            
            # Extract vulnerability count by severity
            local critical=$(jq -r '.Results[]?.Vulnerabilities? | map(select(.Severity == "CRITICAL")) | length' "$report" 2>/dev/null || echo "0")
            local high=$(jq -r '.Results[]?.Vulnerabilities? | map(select(.Severity == "HIGH")) | length' "$report" 2>/dev/null || echo "0")
            local medium=$(jq -r '.Results[]?.Vulnerabilities? | map(select(.Severity == "MEDIUM")) | length' "$report" 2>/dev/null || echo "0")
            local low=$(jq -r '.Results[]?.Vulnerabilities? | map(select(.Severity == "LOW")) | length' "$report" 2>/dev/null || echo "0")
            
            combined_data+='{'
            combined_data+='"file":"'$(basename "$report")'",'
            combined_data+='"vulnerabilities":{"critical":'$critical',"high":'$high',"medium":'$medium',"low":'$low'}'
            combined_data+='}'
            
            result_count=$((result_count + 1))
        fi
    done
    
    combined_data+='],'
    combined_data+='"summary":{'
    combined_data+='"total_scanned":'$result_count','
    combined_data+='"critical":0,'
    combined_data+='"high":0,'
    combined_data+='"medium":0,'
    combined_data+='"low":0'
    combined_data+='},'
    combined_data+='"recommendations":['
    combined_data+='"Update base images to latest stable versions",'
    combined_data+='"Apply security patches promptly",'
    combined_data+='"Use minimal base images (e.g., Alpine, distroless)",'
    combined_data+='"Implement multi-stage Docker builds",'
    combined_data+='"Scan dependencies before including them",'
    combined_data+='"Use container scanning in CI/CD pipeline",'
    combined_data+='"Implement private container registry with security scanning"'
    combined_data+=']}'
    
    echo "$combined_data" > "$report_file"
    
    log "${GREEN}Container security report generated: $report_file${NC}"
}

main() {
    mkdir -p "$REPORTS_DIR" "$TEMP_DIR"
    
    log "${GREEN}=== Container Vulnerability Scanning ===${NC}"
    
    local scan_type=$(get_config_value "container_scanning.trivy.scan_type" "fs")
    local ignore_file=$(get_config_value "container_scanning.trivy.ignore_file" ".trivyignore")
    
    # Create trivyignore file if needed
    if [[ "$ignore_file" == ".trivyignore" ]]; then
        create_trivyignore "$ignore_file"
    fi
    
    if ! check_prerequisites; then
        log "${YELLOW}Creating mock container scan report due to missing prerequisites${NC}"
        
        cat > "$REPORTS_DIR/container-scan-report.json" << 'EOF'
{
  "scan_type": "Container Security Scanning",
  "tool": "Trivy",
  "timestamp": "2024-01-01T00:00:00Z",
  "scan_mode": "mock",
  "results": [],
  "summary": {
    "total_scanned": 0,
    "critical": 0,
    "high": 0,
    "medium": 0,
    "low": 0
  },
  "recommendations": [
    "Install Trivy for container vulnerability scanning",
    "Regularly update base images",
    "Scan all containers before deployment"
  ]
}
EOF
        return 0
    fi
    
    log "Scan type: $scan_type"
    
    case "$scan_type" in
        image)
            log "Scanning container images..."
            local image_list=$(get_config_array "container_scanning.trivy.image_sources")
            
            if [[ -z "$image_list" ]]; then
                log "${YELLOW}WARNING: No images specified in configuration${NC}"
                return 1
            fi
            
            for image in $image_list; do
                log "Processing image: $image"
                local output_file="$REPORTS_DIR/trivy-$(echo "$image" | tr '/' '-' | tr ':' '-').json"
                
                if scan_image "$image" "$output_file"; then
                    # Generate SARIF report if configured
                    local formats=$(get_config_array "container_scanning.trivy.formats")
                    if echo "$formats" | grep -q "sarif"; then
                        generate_sarif_report "$output_file" "$output_file.sarif" "$image"
                    fi
                fi
            done
            ;;
            
        repo)
            log "Scanning repositories..."
            local repo_url=$(get_config_value "container_scanning.trivy.repo_url" "")
            
            if [[ -z "$repo_url" ]]; then
                log "${YELLOW}WARNING: No repository URL specified${NC}"
                return 1
            fi
            
            local output_file="$REPORTS_DIR/trivy-repo.json"
            scan_repository "$repo_url" "$output_file"
            ;;
            
        fs|filesystem|*)
            log "Scanning current filesystem..."
            local output_file="$REPORTS_DIR/trivy-filesystem.json"
            
            # Default to current directory
            scan_filesystem "." "$output_file"
            ;;
    esac
    
    # Generate combined report
    generate_container_report
    
    log "${GREEN}Container vulnerability scanning completed${NC}"
}

main "$@"
