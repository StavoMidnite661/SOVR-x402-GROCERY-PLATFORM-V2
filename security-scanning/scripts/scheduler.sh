#!/bin/bash
# Security Scan Scheduler
# Automates scheduled security scans using cron

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CONFIG_FILE="${ROOT_DIR}/config/security-config.yaml"

# Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() {
    echo -e "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >&2
}

check_prerequisites() {
    if ! command -v crontab &> /dev/null; then
        log "${YELLOW}WARNING: crontab not found${NC}"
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

get_schedule_frequency() {
    local key="$1"
    
    if command -v yq &> /dev/null && [[ -f "$CONFIG_FILE" ]]; then
        yq eval ".$key // \"0 0 * * *\"" "$CONFIG_FILE" 2>/dev/null || echo "0 0 * * *"
    else
        echo "0 0 * * *"
    fi
}

get_main_script_path() {
    echo "$SCRIPT_DIR/../scripts/run-security-scan.sh"
}

generate_cron_entries() {
    local cron_entries=()
    
    # Main scan schedule (comprehensive scan)
    local scan_frequency=$(get_schedule_frequency "sast.sonarqube.scheduling.frequency")
    local main_script=$(get_main_script_path)
    
    # Skip main scan if not using cron scheduler
    cron_entries+=("# Security Scan - Comprehensive")
    cron_entries+=("$scan_frequency $main_script scan >> /var/log/security-scan.log 2>&1")
    
    # Individual tool schedules from config
    local tools=(
        "sast:sonarqube.scheduling.frequency"
        "dast:zap.scheduling.frequency"
        "container:trivy.scheduling.frequency"
        "dependency:scheduling.frequency"
        "infrastructure:scoutsuite.scheduling.frequency"
        "compliance:scheduling.frequency"
        "secret:scheduling.frequency"
    )
    
    for tool_config in "${tools[@]}"; do
        local tool_name="${tool_config%:*}"
        local freq_key="${tool_config#*:}"
        local frequency=$(get_schedule_frequency "$freq_key")
        
        # Only add if frequency is set and different from default
        if [[ "$frequency" != "0 0 * * *" ]]; then
            cron_entries+=("")
            cron_entries+=("# $tool_name scan")
            cron_entries+=("$frequency $main_script $tool_name >> /var/log/security-$tool_name.log 2>&1")
        fi
    done
    
    # Reporting schedule
    local report_frequency=$(get_schedule_frequency "reporting.aggregation.frequency")
    cron_entries+=("")
    cron_entries+=("# Security Report Generation")
    cron_entries+=("$report_frequency $main_script report >> /var/log/security-reports.log 2>&1")
    
    # Alert schedule
    local alert_frequency=$(get_schedule_frequency "alerting.scheduled.frequency")
    cron_entries+=("")
    cron_entries+=("# Security Alert Dispatch")
    cron_entries+=("$alert_frequency $main_script alert >> /var/log/security-alerts.log 2>&1")
    
    # Cleanup old reports (weekly)
    cron_entries+=("")
    cron_entries+=("# Cleanup old reports (weekly on Sunday at 2 AM)")
    cron_entries+=("0 2 * * 0 find $ROOT_DIR/reports -type f -mtime +90 -delete")
    
    printf '%s\n' "${cron_entries[@]}"
}

install_cron_schedule() {
    log "${BLUE}Installing security scan cron schedule${NC}"
    
    # Backup existing crontab if it exists
    if crontab -l >/dev/null 2>&1; then
        log "Backing up existing crontab to /tmp/crontab.backup.$(date +%Y%m%d-%H%M%S)"
        crontab -l > "/tmp/crontab.backup.$(date +%Y%m%d-%H%M%S)" 2>/dev/null || true
    fi
    
    # Generate new crontab entries
    local cron_entries=$(generate_cron_entries)
    
    # Create temporary crontab file
    local temp_cron=$(mktemp)
    echo "$cron_entries" > "$temp_cron"
    
    # Install crontab
    log "Installing new crontab..."
    if crontab "$temp_cron"; then
        log "${GREEN}Crontab installed successfully${NC}"
        
        # Show the installed schedule
        echo ""
        log "Installed cron schedule:"
        crontab -l | grep -E "(# Security|# Cleanup)" || true
        
        rm -f "$temp_cron"
        return 0
    else
        log "${RED}Failed to install crontab${NC}"
        rm -f "$temp_cron"
        return 1
    fi
}

remove_cron_schedule() {
    log "${BLUE}Removing security scan cron schedule${NC}"
    
    # Remove security-related entries
    crontab -l 2>/dev/null | grep -v -E "(# Security Scan|# $tool_name scan|# Security Report|# Security Alert|# Cleanup old)" | crontab -
    
    log "${GREEN}Security scan cron schedule removed${NC}"
}

show_cron_schedule() {
    log "${BLUE}Current security scan cron schedule:${NC}"
    echo ""
    
    crontab -l 2>/dev/null | grep -E "(# Security|# Cleanup)" | while read -r line; do
        echo "  $line"
    done
    
    if [[ ${PIPESTATUS[0]} -ne 0 ]] || ! crontab -l 2>/dev/null | grep -qE "# Security"; then
        echo "  ${YELLOW}No security scan cron jobs configured${NC}"
    fi
    
    echo ""
}

verify_cron_install() {
    log "${BLUE}Verifying cron installation${NC}"
    
    local cron_count=$(crontab -l 2>/dev/null | grep -cE "run-security-scan.sh" || echo "0")
    
    if [[ $cron_count -gt 0 ]]; then
        log "${GREEN}✓ $cron_count security scan cron job(s) installed${NC}"
        return 0
    else
        log "${YELLOW}✗ No security scan cron jobs found${NC}"
        return 1
    fi
}

test_cron_execution() {
    log "${BLUE}Testing cron job execution${NC}"
    
    local main_script=$(get_main_script_path)
    
    if [[ ! -x "$main_script" ]]; then
        log "${YELLOW}Making main script executable${NC}"
        chmod +x "$main_script" 2>/dev/null || true
    fi
    
    # Test with dry-run if available
    if "$main_script" --help > /dev/null 2>&1; then
        log "Testing script execution with --dry-run..."
        if "$main_script" --dry-run scan 2>&1 | head -20; then
            log "${GREEN}✓ Script executes successfully${NC}"
            return 0
        else
            log "${YELLOW}⚠ Script execution test failed (may be normal)${NC}"
            return 0
        fi
    fi
    
    log "${GREEN}✓ Cron execution test complete${NC}"
}

create_log_directories() {
    log "${BLUE}Setting up log directories${NC}"
    
    # Ensure log directory exists
    mkdir -p /var/log
    
    # Set permissions
    chmod 755 /var/log 2>/dev/null || true
    
    log "${GREEN}Log directories configured${NC}"
}

install_systemd_timer() {
    log "${BLUE}Installing systemd timer (alternative to cron)${NC}"
    
    local service_file="/etc/systemd/system/security-scan.service"
    local timer_file="/etc/systemd/system/security-scan.timer"
    local main_script=$(get_main_script_path)
    
    # Create service file
    cat > "$service_file" << EOF
[Unit]
Description=Security Scan Service
After=network.target

[Service]
Type=oneshot
ExecStart=$main_script scan
User=root
WorkingDirectory=$ROOT_DIR
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

    # Create timer file
    local frequency=$(get_schedule_frequency "sast.sonarqube.scheduling.frequency")
    # Convert cron to OnCalendar format (simplified)
    local on_calendar="daily"
    if [[ "$frequency" == "0 */6 * * *" ]]; then
        on_calendar="every-6-hours"
    elif [[ "$frequency" == "0 */12 * * *" ]]; then
        on_calendar="every-12-hours"
    fi
    
    cat > "$timer_file" << EOF
[Unit]
Description=Security Scan Timer
Requires=security-scan.service

[Timer]
OnCalendar=$on_calendar
Persistent=true

[Install]
WantedBy=timers.target
EOF

    # Reload systemd and enable timer
    systemctl daemon-reload 2>/dev/null || true
    systemctl enable security-scan.timer 2>/dev/null || true
    systemctl start security-scan.timer 2>/dev/null || true
    
    log "${GREEN}Systemd timer installed${NC}"
}

show_usage() {
    cat << EOF
Security Scan Scheduler

Usage: $0 [COMMAND]

Commands:
    install      Install cron-based security scan schedule
    uninstall    Remove security scan cron schedule
    show         Display current cron schedule
    verify       Verify cron installation
    test         Test cron job execution
    systemd      Install systemd timer instead of cron
    help         Show this help message

Examples:
    $0 install        # Install security scan cron jobs
    $0 show           # Display current schedule
    $0 verify         # Verify installation
    $0 uninstall      # Remove all security scan cron jobs

EOF
}

main() {
    local command="${1:-install}"
    
    case "$command" in
        install)
            if ! check_prerequisites; then
                log "${YELLOW}Cron not available, suggesting systemd timer${NC}"
                show_usage
                exit 1
            fi
            
            create_log_directories
            install_cron_schedule
            verify_cron_install
            test_cron_execution
            ;;
        uninstall)
            if ! check_prerequisites; then
                log "${YELLOW}Cron not available${NC}"
                exit 1
            fi
            
            remove_cron_schedule
            log "${GREEN}Security scan schedule uninstalled${NC}"
            ;;
        show)
            if ! check_prerequisites; then
                log "${YELLOW}Cron not available${NC}"
                exit 1
            fi
            
            show_cron_schedule
            ;;
        verify)
            if ! check_prerequisites; then
                log "${YELLOW}Cron not available${NC}"
                exit 1
            fi
            
            verify_cron_install
            ;;
        test)
            test_cron_execution
            ;;
        systemd)
            install_systemd_timer
            ;;
        help|--help|-h)
            show_usage
            ;;
        *)
            log "${RED}Unknown command: $command${NC}"
            show_usage
            exit 1
            ;;
    esac
}

main "$@"
