#!/bin/bash
# Security Alerting and Notification System
# Sends security alerts through multiple channels (email, Slack, PagerDuty, etc.)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CONFIG_FILE="${ROOT_DIR}/config/security-config.yaml"
REPORTS_DIR="${ROOT_DIR}/reports"
ALERTS_DIR="${ROOT_DIR}/alerts"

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
    
    if command -v curl &> /dev/null; then
        has_tools=true
    fi
    
    if command -v jq &> /dev/null; then
        has_tools=true
    fi
    
    if command -v mail &> /dev/null || command -v sendmail &> /dev/null; then
        has_tools=true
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

load_security_summary() {
    local report_dir="$1"
    
    # Aggregate vulnerability counts from all reports
    local summary="{"
    summary+='"timestamp":"'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",'
    summary+='"reports_analyzed":0,'
    summary+='"total_vulnerabilities":0,'
    summary+='"critical":0,'
    summary+='"high":0,'
    summary+='"medium":0,'
    summary+='"low":0,'
    summary+='"scan_types":['
    
    local first=true
    local total_critical=0
    local total_high=0
    local total_medium=0
    local total_low=0
    local report_count=0
    
    for report in "$report_dir"/*-report.json; do
        if [[ -f "$report" ]]; then
            report_count=$((report_count + 1))
            
            local scan_type=$(basename "$report" -report.json)
            
            if [[ "$first" == "true" ]]; then
                first=false
            else
                summary+=","
            fi
            summary+='"'$scan_type'"'
            
            # Extract counts based on report type
            case "$scan_type" in
                sast)
                    summary+=$(jq -r '
                        , "sast_critical": (.summary.critical // 0)
                        , "sast_high": (.summary.high // 0)
                        , "sast_medium": (.summary.medium // 0)
                        , "sast_low": (.summary.low // 0)
                    ' "$report" 2>/dev/null)
                    ;;
                dast)
                    summary+=$(jq -r '
                        , "dast_critical": (.summary.critical // 0)
                        , "dast_high": (.summary.high // 0)
                        , "dast_medium": (.summary.medium // 0)
                        , "dast_low": (.summary.low // 0)
                    ' "$report" 2>/dev/null)
                    ;;
                container)
                    summary+=$(jq -r '
                        , "container_critical": (.summary.critical // 0)
                        , "container_high": (.summary.high // 0)
                        , "container_medium": (.summary.medium // 0)
                        , "container_low": (.summary.low // 0)
                    ' "$report" 2>/dev/null)
                    ;;
                dependency)
                    summary+=$(jq -r '
                        , "dep_critical": (.summary.critical // 0)
                        , "dep_high": (.summary.high // 0)
                        , "dep_medium": (.summary.medium // 0)
                        , "dep_low": (.summary.low // 0)
                    ' "$report" 2>/dev/null)
                    ;;
                secret)
                    summary+=$(jq -r '
                        , "secret_issues": (.summary.total_secrets_found // 0)
                    ' "$report" 2>/dev/null)
                    ;;
            esac
            
            # Add to totals
            total_critical=$(jq -r '.summary.critical // 0' "$report" 2>/dev/null | awk '{s+=$1} END {print s+'$total_critical'}')
            total_high=$(jq -r '.summary.high // 0' "$report" 2>/dev/null | awk '{s+=$1} END {print s+'$total_high'}')
            total_medium=$(jq -r '.summary.medium // 0' "$report" 2>/dev/null | awk '{s+=$1} END {print s+'$total_medium'}')
            total_low=$(jq -r '.summary.low // 0' "$report" 2>/dev/null | awk '{s+=$1} END {print s+'$total_low'}')
        fi
    done
    
    summary+='],'
    summary+='"report_count":'$report_count','
    summary+='"total_critical":'$total_critical','
    summary+='"total_high":'$total_high','
    summary+='"total_medium":'$total_medium','
    summary+='"total_low":'$total_low','
    summary+='"total_vulnerabilities":'$((total_critical + total_high + total_medium + total_low))
    summary+='}'
    
    echo "$summary"
}

generate_alert_message() {
    local summary="$1"
    local alert_type="$2"
    
    local severity=""
    local total_critical=$(echo "$summary" | jq -r '.total_critical')
    local total_high=$(echo "$summary" | jq -r '.total_high')
    
    if [[ $total_critical -gt 0 ]]; then
        severity="CRITICAL"
    elif [[ $total_high -gt 0 ]]; then
        severity="HIGH"
    else
        severity="INFO"
    fi
    
    case "$alert_type" in
        slack)
            generate_slack_message "$summary" "$severity"
            ;;
        email)
            generate_email_message "$summary" "$severity"
            ;;
        pagerduty)
            generate_pagerduty_message "$summary" "$severity"
            ;;
        teams)
            generate_teams_message "$summary" "$severity"
            ;;
        *)
            generate_default_message "$summary" "$severity"
            ;;
    esac
}

generate_slack_message() {
    local summary="$1"
    local severity="$2"
    
    local color=""
    local emoji=""
    
    case "$severity" in
        CRITICAL)
            color="danger"
            emoji=":rotating_light:"
            ;;
        HIGH)
            color="warning"
            emoji=":warning:"
            ;;
        INFO)
            color="good"
            emoji=":information_source:"
            ;;
    esac
    
    local report_count=$(echo "$summary" | jq -r '.report_count')
    local total_vulns=$(echo "$summary" | jq -r '.total_vulnerabilities')
    
    cat << EOF
{
  "text": "$emoji Security Scan Alert - $severity Severity",
  "username": "SecurityBot",
  "icon_emoji": ":shield:",
  "attachments": [
    {
      "color": "$color",
      "title": "Security Scan Results",
      "fields": [
        {
          "title": "Total Reports",
          "value": "$report_count",
          "short": true
        },
        {
          "title": "Total Vulnerabilities",
          "value": "$total_vulns",
          "short": true
        },
        {
          "title": "Critical",
          "value": "$(echo "$summary" | jq -r '.total_critical')",
          "short": true
        },
        {
          "title": "High",
          "value": "$(echo "$summary" | jq -r '.total_high')",
          "short": true
        },
        {
          "title": "Medium",
          "value": "$(echo "$summary" | jq -r '.total_medium')",
          "short": true
        },
        {
          "title": "Low",
          "value": "$(echo "$summary" | jq -r '.total_low')",
          "short": true
        }
      ],
      "footer": "Security Scanner",
      "ts": $(date +%s)
    }
  ]
}
EOF
}

generate_email_message() {
    local summary="$1"
    local severity="$2"
    
    local subject="Security Alert - $severity Severity Issues Detected"
    local report_count=$(echo "$summary" | jq -r '.report_count')
    local total_vulns=$(echo "$summary" | jq -r '.total_vulnerabilities')
    
    cat << EOF
Subject: $subject

SECURITY SCAN ALERT - $severity SEVERITY

Scan Summary:
- Scan Date: $(date)
- Reports Analyzed: $report_count
- Total Vulnerabilities: $total_vulns

Severity Breakdown:
- Critical: $(echo "$summary" | jq -r '.total_critical')
- High: $(echo "$summary" | jq -r '.total_high')
- Medium: $(echo "$summary" | jq -r '.total_medium')
- Low: $(echo "$summary" | jq -r '.total_low')

Scan Types:
$(echo "$summary" | jq -r '.scan_types[]' | sed 's/^/- /')

Required Actions:
$(
    case "$severity" in
        CRITICAL)
            echo "- IMMEDIATE ACTION REQUIRED"
            echo "- Review critical vulnerabilities within 24 hours"
            echo "- Implement emergency patches if available"
            ;;
        HIGH)
            echo "- Address high severity issues within 72 hours"
            echo "- Schedule security team review"
            echo "- Plan remediation strategy"
            ;;
        *)
            echo "- Review findings during next sprint"
            echo "- Update security backlog"
            ;;
    esac
)

For detailed information, please refer to the security reports in the reports/ directory.

---
Automated Security Scanner
$(date)
EOF
}

generate_pagerduty_message() {
    local summary="$1"
    local severity="$2"
    
    local severity_code=0
    local urgency="high"
    
    case "$severity" in
        CRITICAL)
            severity_code=0
            urgency="high"
            ;;
        HIGH)
            severity_code=1
            urgency="high"
            ;;
        *)
            severity_code=2
            urgency="low"
            ;;
    esac
    
    local total_vulns=$(echo "$summary" | jq -r '.total_vulnerabilities')
    
    cat << EOF
{
  "routing_key": "$(get_config_value "alerting.pagerduty.routing_key" "")",
  "event_action": "trigger",
  "payload": {
    "summary": "Security scan detected $total_vulns vulnerabilities ($severity severity)",
    "source": "$(hostname)",
    "severity": "$(echo "$severity" | tr '[:upper:]' '[:lower:]')",
    "custom_details": $(echo "$summary")
  },
  "dedup_key": "security-scan-$(date +%Y%m%d)",
  "links": [
    {
      "href": "file://$(pwd)/reports/",
      "text": "View Security Reports"
    }
  ]
}
EOF
}

generate_teams_message() {
    local summary="$1"
    local severity="$2"
    
    cat << EOF
{
  "@type": "MessageCard",
  "@context": "http://schema.org/extensions",
  "summary": "Security Alert",
  "themeColor": "$(
    case "$severity" in
        CRITICAL) echo "FF0000" ;;
        HIGH) echo "FFA500" ;;
        *) echo "00FF00" ;;
    esac
  )",
  "title": "Security Scan Alert - $severity Severity",
  "sections": [
    {
      "activityTitle": "Security Vulnerability Scan Results",
      "activitySubtitle": "$(date)",
      "facts": [
        {
          "name": "Total Vulnerabilities",
          "value": "$(echo "$summary" | jq -r '.total_vulnerabilities')"
        },
        {
          "name": "Critical",
          "value": "$(echo "$summary" | jq -r '.total_critical')"
        },
        {
          "name": "High",
          "value": "$(echo "$summary" | jq -r '.total_high')"
        },
        {
          "name": "Medium",
          "value": "$(echo "$summary" | jq -r '.total_medium')"
        },
        {
          "name": "Low",
          "value": "$(echo "$summary" | jq -r '.total_low')"
        }
      ],
      "markdown": true
    }
  ]
}
EOF
}

generate_default_message() {
    local summary="$1"
    local severity="$2"
    
    cat << EOF
SECURITY ALERT - $severity SEVERITY
====================================

Scan Date: $(date)
Total Vulnerabilities: $(echo "$summary" | jq -r '.total_vulnerabilities')
Critical: $(echo "$summary" | jq -r '.total_critical')
High: $(echo "$summary" | jq -r '.total_high')
Medium: $(echo "$summary" | jq -r '.total_medium')
Low: $(echo "$summary" | jq -r '.total_low')

Action Required: Review security reports in $(pwd)/reports/
EOF
}

send_slack_alert() {
    local message="$1"
    local webhook_url=$(get_config_value "alerting.slack.webhook_url" "")
    local channel=$(get_config_value "alerting.slack.channel" "#security-alerts")
    
    if [[ -z "$webhook_url" ]]; then
        log "${YELLOW}Slack webhook not configured${NC}"
        return 1
    fi
    
    # Add channel to message
    local message_with_channel=$(echo "$message" | jq -c ". + {channel: \"$channel\"}")
    
    log "${BLUE}Sending Slack alert to $channel${NC}"
    
    if curl -s -X POST -H 'Content-type: application/json' \
        --data "$message_with_channel" \
        "$webhook_url" > /dev/null 2>&1; then
        log "${GREEN}Slack alert sent successfully${NC}"
        return 0
    else
        log "${RED}Failed to send Slack alert${NC}"
        return 1
    fi
}

send_email_alert() {
    local subject="$1"
    local body="$2"
    local recipients=$(get_config_array "reporting.distribution.[0].recipients")
    
    if [[ -z "$recipients" ]]; then
        log "${YELLOW}Email recipients not configured${NC}"
        return 1
    fi
    
    log "${BLUE}Sending email alert to: $recipients${NC}"
    
    # Try mail command first, then sendmail
    if command -v mail &> /dev/null; then
        echo "$body" | mail -s "$subject" $recipients
    elif command -v sendmail &> /dev/null; then
        {
            echo "To: $recipients"
            echo "Subject: $subject"
            echo ""
            echo "$body"
        } | sendmail $recipients
    else
        log "${YELLOW}Neither mail nor sendmail available${NC}"
        return 1
    fi
    
    log "${GREEN}Email alert sent${NC}"
    return 0
}

send_pagerduty_alert() {
    local message="$1"
    local routing_key=$(get_config_value "alerting.pagerduty.routing_key" "")
    
    if [[ -z "$routing_key" ]]; then
        log "${YELLOW}PagerDuty routing key not configured${NC}"
        return 1
    fi
    
    log "${BLUE}Sending PagerDuty alert${NC}"
    
    # Update message with routing key
    local message_with_key=$(echo "$message" | jq -c ".routing_key = \"$routing_key\"")
    
    if curl -s -X POST -H 'Content-type: application/json' \
        --data "$message_with_key" \
        'https://events.pagerduty.com/v2/enqueue' > /dev/null 2>&1; then
        log "${GREEN}PagerDuty alert sent${NC}"
        return 0
    else
        log "${RED}Failed to send PagerDuty alert${NC}"
        return 1
    fi
}

send_teams_alert() {
    local message="$1"
    local webhook_url=$(get_config_value "alerting.teams.webhook_url" "")
    
    if [[ -z "$webhook_url" ]]; then
        log "${YELLOW}Teams webhook not configured${NC}"
        return 1
    fi
    
    log "${BLUE}Sending Microsoft Teams alert${NC}"
    
    if curl -s -X POST -H 'Content-type: application/json' \
        --data "$message" \
        "$webhook_url" > /dev/null 2>&1; then
        log "${GREEN}Teams alert sent${NC}"
        return 0
    else
        log "${RED}Failed to send Teams alert${NC}"
        return 1
    fi
}

escalate_alert() {
    local summary="$1"
    local severity="$2"
    local escalation_delay=$(get_config_value "alerting.escalation.levels.[1].delay_minutes" "120")
    
    log "${YELLOW}Scheduling escalation in $escalation_delay minutes${NC}"
    
    # Create escalation job file
    cat > "$ALERTS_DIR/escalation-$(date +%s).json" << EOF
{
  "scheduled_for": "$(date -d "+$escalation_delay minutes" -u +%Y-%m-%dT%H:%M:%SZ)",
  "original_severity": "$severity",
  "summary": $summary
}
EOF
    
    log "${GREEN}Escalation scheduled${NC}"
}

process_scheduled_escalations() {
    local now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
    
    for escalation_file in "$ALERTS_DIR"/escalation-*.json; do
        if [[ -f "$escalation_file" ]]; then
            local scheduled_for=$(jq -r '.scheduled_for' "$escalation_file" 2>/dev/null || echo "")
            
            if [[ -n "$scheduled_for" && "$scheduled_for" < "$now" ]]; then
                log "${BLUE}Processing scheduled escalation: $(basename "$escalation_file")${NC}"
                
                # Resend with higher severity
                local summary=$(jq -r '.summary' "$escalation_file")
                local severity="CRITICAL"
                
                escalate_alert "$summary" "$severity"
                
                # Remove processed escalation
                rm -f "$escalation_file"
            fi
        fi
    done
}

main() {
    mkdir -p "$ALERTS_DIR"
    
    log "${GREEN}=== Security Alerting System ===${NC}"
    
    if ! check_prerequisites; then
        log "${YELLOW}Some prerequisites missing, continuing anyway${NC}"
    fi
    
    # Load security summary
    local summary=$(load_security_summary "$REPORTS_DIR")
    
    log "Security Summary:"
    echo "$summary" | jq -r '. | "  Reports: \(.report_count), Total: \(.total_vulnerabilities), Critical: \(.total_critical), High: \(.total_high)"'
    
    # Process scheduled escalations
    process_scheduled_escalations
    
    # Check if real-time alerts are enabled
    if ! get_config_bool "alerting.real_time.enabled" "true"; then
        log "${YELLOW}Real-time alerts disabled${NC}"
        return 0
    fi
    
    local severity_threshold=$(get_config_value "alerting.real_time.threshold" "HIGH")
    local total_critical=$(echo "$summary" | jq -r '.total_critical')
    local total_high=$(echo "$summary" | jq -r '.total_high')
    
    # Determine if alert should be sent
    local should_alert=false
    if [[ "$severity_threshold" == "CRITICAL" && $total_critical -gt 0 ]]; then
        should_alert=true
    elif [[ "$severity_threshold" == "HIGH" && ($total_critical -gt 0 || $total_high -gt 0) ]]; then
        should_alert=true
    elif [[ "$severity_threshold" == "MEDIUM" ]]; then
        should_alert=true
    fi
    
    if [[ "$should_alert" == "true" ]]; then
        log "${GREEN}Sending security alerts${NC}"
        
        # Slack alert
        if get_config_bool "alerting.slack.enabled" "true"; then
            local slack_msg=$(generate_alert_message "$summary" "slack")
            send_slack_alert "$slack_msg"
        fi
        
        # Email alert
        if get_config_bool "alerting.email.enabled" "true"; then
            local email_msg=$(generate_alert_message "$summary" "email")
            local email_subject=$(echo "$email_msg" | grep "^Subject:" | cut -d' ' -f2-)
            local email_body=$(echo "$email_msg" | sed '1,/^$/d')
            send_email_alert "$email_subject" "$email_body"
        fi
        
        # PagerDuty alert
        if get_config_bool "alerting.pagerduty.enabled" "false"; then
            local pd_msg=$(generate_alert_message "$summary" "pagerduty")
            send_pagerduty_alert "$pd_msg"
        fi
        
        # Teams alert
        if get_config_bool "alerting.teams.enabled" "false"; then
            local teams_msg=$(generate_alert_message "$summary" "teams")
            send_teams_alert "$teams_msg"
        fi
        
        # Schedule escalation if configured
        if get_config_bool "alerting.escalation.enabled" "true"; then
            local current_severity="HIGH"
            if [[ $total_critical -gt 0 ]]; then
                current_severity="CRITICAL"
            fi
            escalate_alert "$summary" "$current_severity"
        fi
    else
        log "${YELLOW}No alerts to send (below threshold)${NC}"
    fi
    
    # Save alert log
    local alert_log="$ALERTS_DIR/alert-$(date +%Y%m%d-%H%M%S).json"
    echo "$summary" > "$alert_log"
    
    log "${GREEN}Security alerting completed${NC}"
}

main "$@"
