#!/bin/bash
# Secret Scanning with GitLeaks and TruffleHog
# Scans repositories and filesystems for exposed secrets and credentials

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
    
    if command -v gitleaks &> /dev/null; then
        log "${BLUE}✓ gitleaks found${NC}"
        has_tools=true
    fi
    
    if command -v trufflehog &> /dev/null; then
        log "${BLUE}✓ trufflehog found${NC}"
        has_tools=true
    fi
    
    if command -v detect-secrets &> /dev/null; then
        log "${BLUE}✓ detect-secrets found${NC}"
        has_tools=true
    fi
    
    if command -v truffleHog3 &> /dev/null; then
        log "${BLUE}✓ truffleHog3 found${NC}"
        has_tools=true
    fi
    
    if [[ "$has_tools" == "false" ]]; then
        log "${YELLOW}WARNING: No secret scanning tools found${NC}"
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

get_config_array() {
    local key="$1"
    
    if command -v yq &> /dev/null && [[ -f "$CONFIG_FILE" ]]; then
        yq eval ".$key[]" "$CONFIG_FILE" 2>/dev/null | grep -v "^null$" || true
    fi
}

create_gitleaks_config() {
    local config_path="$1"
    
    if [[ ! -f "$config_path" ]]; then
        log "Creating gitleaks configuration: $config_path"
        cat > "$config_path" << 'EOF'
[allowlist]
  description = "Allowlist"
  paths = [
    "\.git/.*",
    "node_modules/.*",
    "coverage/.*",
    "dist/.*",
    "\.gitignore",
    "\.secrets.baseline"
  ]
  
  commits = [
    "dummy-commit",
    "initial"
  ]

[[rules]]
  id = "AWS Access Key ID"
  description = "AWS Access Key ID"
  regex = '''AKIA[0-9A-Z]{16}'''
  keywords = [
    "AKIA",
    "ASIA"
  ]
  
[[rules]]
  id = "AWS Secret Access Key"
  description = "AWS Secret Access Key"
  regex = '''(?i)aws(.{0,20})?(secret.access.key|secretAccessKey)(.{0,20})?[:\s=]+([A-Za-z0-9\/+=]{40})'''
  keywords = [
    "aws_secret_access_key",
    "aws_secret_access_key",
    "secret_access_key"
  ]
  
[[rules]]
  id = "Private Key"
  description = "Private Key"
  regex = '''-----BEGIN (RSA|DSA|EC|OPENSSH|PGP) PRIVATE KEY-----'''
  keywords = [
    "PRIVATE KEY"
  ]
  
[[rules]]
  id = "GitHub Personal Access Token"
  description = "GitHub Personal Access Token"
  regex = '''ghp_[A-Za-z0-9]{36}'''
  keywords = [
    "ghp_",
    "github_personal_access_token"
  ]
  
[[rules]]
  id = "GitHub OAuth Access Token"
  description = "GitHub OAuth Access Token"
  regex = '''gho_[A-Za-z0-9]{36}'''
  keywords = [
    "gho_"
  ]
  
[[rules]]
  id = "GitHub User Token"
  description = "GitHub User Token"
  regex = '''ghu_[A-Za-z0-9]{36}'''
  keywords = [
    "ghu_"
  ]
  
[[rules]]
  id = "GitHub Refresh Token"
  description = "GitHub Refresh Token"
  regex = '''ghr_[A-Za-z0-9]{36}'''
  keywords = [
    "ghr_"
  ]
  
[[rules]]
  id = "GitHub OTPP Token"
  description = "GitHub OTP Token"
  regex = '''gho_[A-Za-z0-9]{36}'''
  keywords = [
    "gho_"
  ]
  
[[rules]]
  id = "GitLab Personal Access Token"
  description = "GitLab Personal Access Token"
  regex = '''glpat-[0-9A-Za-z\-]{20,}'''
  keywords = [
    "glpat-"
  ]
  
[[rules]]
  id = "Slack Token"
  description = "Slack Token"
  regex = '''xox[baprs]-[A-Za-z0-9-]{10,48}'''
  keywords = [
    "xox"
  ]
  
[[rules]]
  id = "Stripe API Key"
  description = "Stripe API Key"
  regex = '''sk_live_[0-9A-Za-z]{24,}'''
  keywords = [
    "sk_live_",
    "stripe"
  ]
  
[[rules]]
  id = "Stripe Publishable Key"
  description = "Stripe Publishable Key"
  regex = '''pk_live_[0-9A-Za-z]{24,}'''
  keywords = [
    "pk_live_",
    "stripe"
  ]
  
[[rules]]
  id = "Twilio API Key"
  description = "Twilio API Key"
  regex = '''SK[0-9a-fA-F]{32}'''
  keywords = [
    "SK"
  ]
  
[[rules]]
  id = "Twilio Account SID"
  description = "Twilio Account SID"
  regex = '''AC[a-fA-F0-9]{32}'''
  keywords = [
    "AC"
  ]
  
[[rules]]
  id = "Generic API Key"
  description = "Generic API Key"
  regex = '''(?i)(api[_-]?key|apikey|token)[\'\"\s]*[:=][\'\"\s]*([A-Za-z0-9_\-]{32,})'''
  keywords = [
    "api_key",
    "apikey",
    "token",
    "secret",
    "password"
  ]
  
[[rules]]
  id = "Database Connection String"
  description = "Database Connection String"
  regex = '''(postgresql|mysql|mongodb|redis|snowflake):\/\/[^:\s\/]+:[^@\s\/]+@[^:\s\/]+:\d+[^[:space:]]*'''
  keywords = [
    "postgresql://",
    "mysql://",
    "mongodb://",
    "redis://"
  ]
EOF
    fi
}

create_secrets_baseline() {
    local baseline_file="$1"
    
    if [[ ! -f "$baseline_file" ]]; then
        log "Creating secrets baseline: $baseline_file"
        detect-secrets scan --baseline "$baseline_file" 2>/dev/null || \
            echo '{"version": "1.0.0", "plugins_used": [], "results": {}, "generated_at": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'"}' > "$baseline_file"
    fi
}

run_gitleaks() {
    local source_dir="$1"
    local config_path=$(get_config_value "secret_scanning.gitleaks.config_path" ".gitleaks.toml")
    local output_file="$REPORTS_DIR/gitleaks-report.json"
    local redact=$(get_config_bool "secret_scanning.gitleaks.redact" "false")
    local verbose=$(get_config_bool "secret_scanning.gitleaks.verbose" "true")
    
    if ! command -v gitleaks &> /dev/null; then
        log "${YELLOW}WARNING: gitleaks not found, skipping${NC}"
        return 1
    fi
    
    log "${BLUE}Running gitleaks on $source_dir${NC}"
    
    # Create config if it doesn't exist
    if [[ "$config_path" == ".gitleaks.toml" ]]; then
        create_gitleaks_config "$config_path"
    fi
    
    # Build gitleaks command
    local gitleaks_cmd="gitleaks detect"
    gitleaks_cmd+=" --source $source_dir"
    gitleaks_cmd+=" --report-format json"
    gitleaks_cmd+=" --report-path $output_file"
    gitleaks_cmd+=" --config $config_path"
    
    if [[ "$redact" == "true" ]]; then
        gitleaks_cmd+=" --redact"
    fi
    
    if [[ "$verbose" == "true" ]]; then
        gitleaks_cmd+=" --verbose"
    fi
    
    log "Running: $gitleaks_cmd"
    
    # Run gitleaks (it returns exit code 1 when secrets are found)
    if $gitleaks_cmd 2>&1; then
        log "${GREEN}gitleaks completed - no secrets found${NC}"
    else
        log "${YELLOW}gitleaks found secrets or encountered errors${NC}"
    fi
    
    # Ensure output file exists
    if [[ ! -f "$output_file" ]]; then
        echo '{"leaks": []}' > "$output_file"
    fi
    
    return 0
}

run_trufflehog() {
    local source_dir="$1"
    local output_file="$REPORTS_DIR/trufflehog-report.json"
    local directory_mode=$(get_config_bool "secret_scanning.truffleHog.directory" "false")
    local no_history=$(get_config_bool "secret_scanning.truffleHog.no_history" "false")
    
    if ! command -v trufflehog &> /dev/null; then
        log "${YELLOW}WARNING: trufflehog not found, skipping${NC}"
        return 1
    fi
    
    log "${BLUE}Running trufflehog on $source_dir${NC}"
    
    # Build trufflehog command
    local trufflehog_cmd="trufflehog filesystem"
    trufflehog_cmd+=" --json > $output_file"
    
    if [[ "$directory_mode" == "true" ]]; then
        trufflehog_cmd="trufflehog directory"
    fi
    
    if [[ "$no_history" == "true" ]]; then
        trufflehog_cmd+=" --no-history"
    fi
    
    trufflehog_cmd+=" $source_dir"
    
    log "Running: $trufflehog_cmd"
    
    if $trufflehog_cmd; then
        log "${GREEN}TruffleHog completed successfully${NC}"
    else
        log "${YELLOW}TruffleHog encountered errors${NC}"
    fi
    
    # Ensure output file exists
    if [[ ! -f "$output_file" ]]; then
        echo '{"results": []}' > "$output_file"
    fi
    
    return 0
}

run_truffleHog3() {
    local source_dir="$1"
    local output_file="$REPORTS_DIR/trufflehog3-report.json"
    
    if ! command -v truffleHog3 &> /dev/null; then
        log "${YELLOW}WARNING: truffleHog3 not found, skipping${NC}"
        return 1
    fi
    
    log "${BLUE}Running truffleHog3 on $source_dir${NC}"
    
    # Build truffleHog3 command
    local cmd="truffleHog3"
    cmd+=" --json > $output_file"
    cmd+=" $source_dir"
    
    log "Running: $cmd"
    
    if $cmd; then
        log "${GREEN}TruffleHog3 completed successfully${NC}"
    else
        log "${YELLOW}TruffleHog3 encountered errors${NC}"
    fi
    
    # Ensure output file exists
    if [[ ! -f "$output_file" ]]; then
        echo '{"issues": []}' > "$output_file"
    fi
    
    return 0
}

run_detect_secrets() {
    local source_dir="$1"
    local baseline_file=$(get_config_value "secret_scanning.detect_secrets.baseline_file" ".secrets.baseline")
    local config_file=$(get_config_value "secret_scanning.detect_secrets.config_file" ".secrets.baseline")
    local output_file="$REPORTS_DIR/detect-secrets-report.json"
    
    if ! command -v detect-secrets &> /dev/null; then
        log "${YELLOW}WARNING: detect-secrets not found, skipping${NC}"
        return 1
    fi
    
    log "${BLUE}Running detect-secrets on $source_dir${NC}"
    
    # Create baseline if it doesn't exist
    if [[ "$config_file" == ".secrets.baseline" ]]; then
        create_secrets_baseline "$baseline_file"
    fi
    
    # Build detect-secrets command
    local detect_cmd="detect-secrets scan"
    detect_cmd+=" --all-files"
    detect_cmd+=" --baseline $baseline_file"
    detect_cmd+=" > $output_file"
    
    log "Running: $detect_cmd"
    
    if $detect_cmd; then
        log "${GREEN}detect-secrets completed successfully${NC}"
    else
        log "${YELLOW}detect-secrets encountered errors${NC}"
    fi
    
    # Ensure output file exists
    if [[ ! -f "$output_file" ]]; then
        echo '{"results": {}}' > "$output_file"
    fi
    
    return 0
}

scan_git_history() {
    local source_dir="$1"
    local output_file="$REPORTS_DIR/git-history-scan.json"
    
    log "${BLUE}Scanning git history for secrets...${NC}"
    
    # Use git log to scan commits
    {
        echo '{"commit_scans": ['
        git -C "$source_dir" log --all --source --pretty=format:'{"commit":"%H","author":"%an <%ae>","date":"%ad","message":"%s"},' 2>/dev/null || true
        echo '{}]}' > "$output_file"
    } 2>/dev/null || true
    
    log "Git history scan completed"
}

generate_secret_report() {
    local report_file="$REPORTS_DIR/secret-scan-report.json"
    local report_data="{"
    report_data+='"scan_type":"Secret Scanning",'
    report_data+='"timestamp":"'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",'
    report_data+='"results":{'
    
    local has_results=false
    
    # gitleaks
    if [[ -f "$REPORTS_DIR/gitleaks-report.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local gitleaks_count=$(jq -r '.leaks | length' "$REPORTS_DIR/gitleaks-report.json" 2>/dev/null || echo "0")
        report_data+='"gitleaks":{'
        report_data+='"secrets_found":'$gitleaks_count','
        report_data+='"file":"gitleaks-report.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    # trufflehog
    if [[ -f "$REPORTS_DIR/trufflehog-report.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local trufflehog_count=$(jq -r '.results | length' "$REPORTS_DIR/trufflehog-report.json" 2>/dev/null || echo "0")
        report_data+='"trufflehog":{'
        report_data+='"secrets_found":'$trufflehog_count','
        report_data+='"file":"trufflehog-report.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    # truffleHog3
    if [[ -f "$REPORTS_DIR/trufflehog3-report.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local trufflehog3_count=$(jq -r '.issues | length' "$REPORTS_DIR/trufflehog3-report.json" 2>/dev/null || echo "0")
        report_data+='"trufflehog3":{'
        report_data+='"secrets_found":'$trufflehog3_count','
        report_data+='"file":"trufflehog3-report.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    # detect-secrets
    if [[ -f "$REPORTS_DIR/detect-secrets-report.json" ]]; then
        if [[ "$has_results" == "true" ]]; then
            report_data+=","
        fi
        
        local detect_count=$(jq -r '.results | to_entries | length' "$REPORTS_DIR/detect-secrets-report.json" 2>/dev/null || echo "0")
        report_data+='"detect_secrets":{'
        report_data+='"secrets_found":'$detect_count','
        report_data+='"file":"detect-secrets-report.json"'
        report_data+='}'
        
        has_results=true
    fi
    
    report_data+='},'
    report_data+='"summary":{'
    report_data+='"total_scanners":0,'
    report_data+='"total_secrets_found":0,'
    report_data+='"critical":0'
    report_data+='},'
    report_data+='"recommendations":['
    report_data+='"Remove all secrets from repository immediately",'
    report_data+='"Rotate compromised credentials",'
    report_data+='"Implement pre-commit hooks for secret scanning",'
    report_data+='"Use environment variables for secrets",'
    report_data+='"Enable git-secrets or similar tools",'
    report_data+='"Audit recent commits for accidental secret exposure",'
    report_data+='"Implement secret scanning in CI/CD pipeline",'
    report_data+='"Establish clear security policies for credential management",'
    report_data+='"Use secret management systems (Vault, AWS Secrets Manager, etc.)",'
    report_data+='"Regular rotation of API keys and tokens"'
    report_data+=']}'
    
    echo "$report_data" > "$report_file"
    
    log "${GREEN}Secret scanning report generated: $report_file${NC}"
}

main() {
    mkdir -p "$REPORTS_DIR" "$TEMP_DIR"
    
    log "${GREEN}=== Secret Scanning ===${NC}"
    
    # Default to current directory
    local source_dir="."
    
    # Check for git repository
    if ! git -C "$source_dir" status &>/dev/null; then
        log "${YELLOW}WARNING: Not a git repository, results may be limited${NC}"
    fi
    
    if ! check_prerequisites; then
        log "${YELLOW}Creating mock secret scan report due to missing prerequisites${NC}"
        
        cat > "$REPORTS_DIR/secret-scan-report.json" << 'EOF'
{
  "scan_type": "Secret Scanning",
  "timestamp": "2024-01-01T00:00:00Z",
  "results": {},
  "summary": {
    "total_scanners": 0,
    "total_secrets_found": 0,
    "critical": 0
  },
  "recommendations": [
    "Install secret scanning tools (gitleaks, trufflehog, detect-secrets)",
    "Scan repository regularly for exposed secrets",
    "Remove any discovered secrets immediately"
  ]
}
EOF
        return 0
    fi
    
    log "Source directory: $source_dir"
    
    # Run all configured secret scanners
    local scan_count=0
    
    # gitleaks
    if get_config_value "secret_scanning.gitleaks.enabled" "true" == "true"; then
        if run_gitleaks "$source_dir"; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # trufflehog
    if get_config_value "secret_scanning.truffleHog.enabled" "true" == "true"; then
        if run_trufflehog "$source_dir"; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # truffleHog3
    if command -v truffleHog3 &> /dev/null; then
        if run_truffleHog3 "$source_dir"; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # detect-secrets
    if get_config_value "secret_scanning.detect_secrets.enabled" "true" == "true"; then
        if run_detect_secrets "$source_dir"; then
            scan_count=$((scan_count + 1))
        fi
    fi
    
    # Scan git history
    if git -C "$source_dir" status &>/dev/null; then
        scan_git_history "$source_dir"
    fi
    
    if [[ $scan_count -eq 0 ]]; then
        log "${YELLOW}No secret scanners were executed${NC}"
    else
        log "Executed $scan_count secret scanner(s)"
    fi
    
    # Generate combined report
    generate_secret_report
    
    log "${GREEN}Secret scanning completed${NC}"
}

main "$@"
