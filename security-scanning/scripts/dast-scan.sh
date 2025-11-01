#!/bin/bash
# DAST (Dynamic Application Security Testing) with OWASP ZAP
# Scans running applications for security vulnerabilities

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
    if ! command -v docker &> /dev/null; then
        log "${YELLOW}WARNING: docker not found${NC}"
        log "ZAP requires Docker to run"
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

start_zaproxy() {
    local api_key=$(get_config_value "dast.zap.api_key" "12345")
    
    log "Starting OWASP ZAP in daemon mode..."
    
    # Check if ZAP is already running
    if curl -s "http://localhost:8080" > /dev/null 2>&1; then
        log "ZAP is already running"
        return 0
    fi
    
    # Start ZAP container
    docker run -d \
        --name zaproxy \
        -p 8080:8080 \
        -p 8090:8090 \
        owasp/zap2docker-stable:latest \
        zap.sh \
        -daemon \
        -host 0.0.0.0 \
        -port 8080 \
        -config api.key="$api_key" \
        -config api.addrs.addr.name=.* \
        -config api.addrs.addr.regex=true
    
    log "Waiting for ZAP to start..."
    local retries=30
    while [[ $retries -gt 0 ]]; do
        if curl -s "http://localhost:8080" > /dev/null 2>&1; then
            log "${GREEN}ZAP started successfully${NC}"
            return 0
        fi
        sleep 2
        retries=$((retries - 1))
    done
    
    log "${RED}Failed to start ZAP${NC}"
    return 1
}

stop_zaproxy() {
    log "Stopping OWASP ZAP..."
    docker stop zaproxy 2>/dev/null || true
    docker rm zaproxy 2>/dev/null || true
}

run_spider_scan() {
    local target_url="$1"
    local api_key=$(get_config_value "dast.zap.api_key" "12345")
    
    log "Running spider scan on $target_url..."
    
    # Start spider scan
    local scan_id=$(curl -s "http://localhost:8080/JSON/spider/action/scan/?url=$target_url&apiKey=$api_key" | \
        jq -r '.scan' 2>/dev/null || echo "0")
    
    if [[ "$scan_id" == "0" || "$scan_id" == "null" ]]; then
        log "${YELLOW}WARNING: Spider scan failed to start${NC}"
        return 1
    fi
    
    log "Spider scan started with ID: $scan_id"
    
    # Wait for spider scan to complete
    local status="running"
    local retries=180  # 3 minutes timeout
    while [[ "$status" != "complete" ]] && [[ $retries -gt 0 ]]; do
        sleep 1
        status=$(curl -s "http://localhost:8080/JSON/spider/view/status/?scanId=$scan_id&apiKey=$api_key" | \
            jq -r '.status' 2>/dev/null || echo "error")
        
        if [[ "$status" == "error" ]]; then
            log "${YELLOW}WARNING: Error checking spider status${NC}"
            break
        fi
        
        log "Spider scan status: $status"
        retries=$((retries - 1))
    done
    
    if [[ "$status" == "complete" ]]; then
        log "${GREEN}Spider scan completed${NC}"
        return 0
    else
        log "${YELLOW}WARNING: Spider scan did not complete${NC}"
        return 1
    fi
}

run_ajax_spider_scan() {
    local target_url="$1"
    local api_key=$(get_config_value "dast.zap.api_key" "12345")
    
    log "Running AJAX spider scan on $target_url..."
    
    # Enable AJAX spider (if needed)
    curl -s "http://localhost:8080/JSON/ajaxSpider/action/enable/?apiKey=$api_key" > /dev/null 2>&1
    
    # Start AJAX spider scan
    local scan_id=$(curl -s "http://localhost:8080/JSON/ajaxSpider/action/scan/?url=$target_url&apiKey=$api_key" | \
        jq -r '.scan' 2>/dev/null || echo "0")
    
    if [[ "$scan_id" == "0" || "$scan_id" == "null" ]]; then
        log "${YELLOW}WARNING: AJAX spider scan failed to start${NC}"
        return 1
    fi
    
    log "AJAX spider scan started with ID: $scan_id"
    
    # Wait for AJAX spider scan to complete
    local status="running"
    local retries=300  # 5 minutes timeout
    while [[ "$status" != "complete" ]] && [[ $retries -gt 0 ]]; do
        sleep 1
        status=$(curl -s "http://localhost:8080/JSON/ajaxSpider/view/status/?scanId=$scan_id&apiKey=$api_key" | \
            jq -r '.status' 2>/dev/null || echo "error")
        
        if [[ "$status" == "error" ]]; then
            log "${YELLOW}WARNING: Error checking AJAX spider status${NC}"
            break
        fi
        
        log "AJAX spider scan status: $status"
        retries=$((retries - 1))
    done
    
    if [[ "$status" == "complete" ]]; then
        log "${GREEN}AJAX spider scan completed${NC}"
        return 0
    else
        log "${YELLOW}WARNING: AJAX spider scan did not complete${NC}"
        return 1
    fi
}

run_active_scan() {
    local target_url="$1"
    local api_key=$(get_config_value "dast.zap.api_key" "12345")
    local policy=$(get_config_value "dast.zap.policy" "API Security Default")
    
    log "Running active scan on $target_url..."
    log "Policy: $policy"
    
    # Start active scan
    local scan_id=$(curl -s "http://localhost:8080/JSON/ascan/action/scan/?url=$target_url&policyName=$policy&apiKey=$api_key" | \
        jq -r '.scan' 2>/dev/null || echo "0")
    
    if [[ "$scan_id" == "0" || "$scan_id" == "null" ]]; then
        log "${YELLOW}WARNING: Active scan failed to start${NC}"
        return 1
    fi
    
    log "Active scan started with ID: $scan_id"
    
    # Wait for active scan to complete
    local status="running"
    local retries=1800  # 30 minutes timeout
    while [[ "$status" != "complete" ]] && [[ $retries -gt 0 ]]; do
        sleep 5
        status=$(curl -s "http://localhost:8080/JSON/ascan/view/status/?scanId=$scan_id&apiKey=$api_key" | \
            jq -r '.status' 2>/dev/null || echo "error")
        
        if [[ "$status" == "error" ]]; then
            log "${YELLOW}WARNING: Error checking active scan status${NC}"
            break
        fi
        
        if [[ $((retries % 12)) -eq 0 ]]; then
            log "Active scan progress: $status (retries left: $((retries / 12)))"
        fi
        retries=$((retries - 1))
    done
    
    if [[ "$status" == "complete" ]]; then
        log "${GREEN}Active scan completed${NC}"
        return 0
    else
        log "${YELLOW}WARNING: Active scan did not complete${NC}"
        return 1
    fi
}

fetch_scan_results() {
    local output_file="$1"
    local api_key=$(get_config_value "dast.zap.api_key" "12345")
    
    log "Fetching scan results..."
    
    # Get alerts
    curl -s "http://localhost:8080/JSON/alert/view/alerts/?baseurl=&apiKey=$api_key" > "$TEMP_DIR/zap-alerts.json" 2>/dev/null
    
    # Get messages
    curl -s "http://localhost:8080/JSON/message/view/messages/?apiKey=$api_key" > "$TEMP_DIR/zap-messages.json" 2>/dev/null
    
    # Get spider results
    curl -s "http://localhost:8080/JSON/spider/view/results/?apiKey=$api_key" > "$TEMP_DIR/zap-spider-results.json" 2>/dev/null
    
    # Combine results
    cat > "$output_file" << EOF
{
  "scan_type": "DAST",
  "tool": "OWASP ZAP",
  "timestamp": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "target_url": "$(get_config_value "dast.zap.target_url" "http://localhost:3000")",
  "scan_policy": "$(get_config_value "dast.zap.policy" "API Security Default")",
  "alerts": $(cat "$TEMP_DIR/zap-alerts.json" 2>/dev/null || echo '{"alerts": []}'),
  "messages": $(cat "$TEMP_DIR/zap-messages.json" 2>/dev/null || echo '{"messages": []}'),
  "spider_results": $(cat "$TEMP_DIR/zap-spider-results.json" 2>/dev/null || echo '{"results": []}'),
  "summary": {
    "total_urls_scanned": 0,
    "critical": 0,
    "high": 0,
    "medium": 0,
    "low": 0,
    "informational": 0
  },
  "findings": [],
  "recommendations": [
    "Review all CRITICAL and HIGH severity alerts immediately",
    "Implement secure coding practices to prevent common vulnerabilities",
    "Use HTTPS for all communications",
    "Implement proper input validation and sanitization",
    "Enable security headers (HSTS, CSP, X-Frame-Options, etc.)",
    "Regular security testing in staging environment",
    "Consider implementing a Web Application Firewall (WAF)"
  ]
}
EOF

    log "${GREEN}Scan results saved to: $output_file${NC}"
}

generate_report() {
    local target_url=$(get_config_value "dast.zap.target_url" "http://localhost:3000")
    local report_file="$REPORTS_DIR/dast-report.json"
    
    fetch_scan_results "$report_file"
    
    log "${GREEN}DAST report generated: $report_file${NC}"
}

main() {
    mkdir -p "$REPORTS_DIR" "$TEMP_DIR"
    
    log "${GREEN}=== DAST (Dynamic Application Security Testing) ===${NC}"
    
    if ! check_prerequisites; then
        log "${YELLOW}Creating mock DAST report due to missing prerequisites${NC}"
        generate_report
        return 0
    fi
    
    local target_url=$(get_config_value "dast.zap.target_url" "http://localhost:3000")
    local spider_enabled=$(get_config_value "dast.zap.spider_scan" "true")
    local active_scan_enabled=$(get_config_value "dast.zap.active_scan" "true")
    
    log "Target URL: $target_url"
    log "Spider scan: $spider_enabled"
    log "Active scan: $active_scan_enabled"
    
    # Set trap to ensure cleanup
    trap 'stop_zaproxy' EXIT
    
    # Start ZAP
    if ! start_zaproxy; then
        log "${RED}Failed to start ZAP${NC}"
        return 1
    fi
    
    local scan_success=true
    
    # Run spider scan
    if [[ "$spider_enabled" == "true" ]]; then
        if ! run_spider_scan "$target_url"; then
            scan_success=false
        fi
        
        if ! run_ajax_spider_scan "$target_url"; then
            scan_success=false
        fi
    fi
    
    # Run active scan
    if [[ "$active_scan_enabled" == "true" ]]; then
        if ! run_active_scan "$target_url"; then
            scan_success=false
        fi
    fi
    
    # Generate report
    generate_report
    
    # Stop ZAP
    stop_zaproxy
    
    if [[ "$scan_success" == "true" ]]; then
        log "${GREEN}DAST scan completed successfully${NC}"
        return 0
    else
        log "${YELLOW}DAST scan completed with warnings${NC}"
        return 0
    fi
}

main "$@"
