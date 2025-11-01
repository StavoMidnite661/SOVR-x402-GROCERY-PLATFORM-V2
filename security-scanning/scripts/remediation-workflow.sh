#!/bin/bash
# Vulnerability Remediation Workflows
# Automates vulnerability tracking, ticketing, and remediation

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CONFIG_FILE="${ROOT_DIR}/config/security-config.yaml"
REPORTS_DIR="${ROOT_DIR}/reports"
WORKFLOWS_DIR="${ROOT_DIR}/workflows"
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
    local has_integration=false
    
    # Check for API integrations
    if command -v curl &> /dev/null; then
        has_integration=true
    fi
    
    if command -v jq &> /dev/null; then
        has_integration=true
    fi
    
    if command -v mail &> /dev/null || command -v sendmail &> /dev/null; then
        has_integration=true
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

load_vulnerability_data() {
    local report_file="$1"
    
    if [[ ! -f "$report_file" ]]; then
        echo "[]"
        return
    fi
    
    # Extract vulnerabilities from various report formats
    local vuln_data=""
    
    case "$(basename "$report_file")" in
        *sast*)
            vuln_data=$(jq -r '.findings[]? | {severity, title, description, location}' "$report_file" 2>/dev/null || echo "[]")
            ;;
        *dast*)
            vuln_data=$(jq -r '.alerts.alerts[]? | {severity, alert, description, url}' "$report_file" 2>/dev/null || echo "[]")
            ;;
        *container*)
            vuln_data=$(jq -r '.Results[]?.Vulnerabilities[]? | {severity, pkg_name, version, cve}' "$report_file" 2>/dev/null || echo "[]")
            ;;
        *dependency*)
            vuln_data=$(jq -r '.results.npm_audit.vulnerabilities[]? | {severity, module_name, title, range}' "$report_file" 2>/dev/null || echo "[]")
            ;;
        *secret*)
            vuln_data=$(jq -r '.results.gitleaks.secrets_found[]? | {severity, rule, file, line}' "$report_file" 2>/dev/null || echo "[]")
            ;;
        *)
            # Generic extraction
            vuln_data=$(jq -r '. | to_entries[] | select(.value | type == "object" and has("vulnerabilities") or has("findings") or has("issues")) | .value' "$report_file" 2>/dev/null || echo "[]")
            ;;
    esac
    
    echo "$vuln_data"
}

categorize_vulnerability() {
    local severity="$1"
    local title="$2"
    
    # Normalize severity
    local norm_severity=$(echo "$severity" | tr '[:upper:]' '[:lower:]')
    
    case "$norm_severity" in
        critical|crit)
            echo "CRITICAL"
            ;;
        high)
            echo "HIGH"
            ;;
        medium|moderate)
            echo "MEDIUM"
            ;;
        low|info|informational)
            echo "LOW"
            ;;
        *)
            # Guess based on title/description
            if echo "$title" | grep -qi "exec\|injection\|rce\|sql\|xss\|csrf"; then
                echo "HIGH"
            elif echo "$title" | grep -qi "bypass\|Traversal\|inclusion"; then
                echo "MEDIUM"
            else
                echo "LOW"
            fi
            ;;
    esac
}

assign_priority() {
    local severity="$1"
    
    case "$severity" in
        CRITICAL)
            echo "P1"
            ;;
        HIGH)
            echo "P2"
            ;;
        MEDIUM)
            echo "P3"
            ;;
        *)
            echo "P4"
            ;;
    esac
}

get_sla_hours() {
    local severity="$1"
    
    case "$severity" in
        CRITICAL)
            echo "24"
            ;;
        HIGH)
            echo "72"
            ;;
        MEDIUM)
            echo "168"  # 1 week
            ;;
        *)
            echo "720"  # 30 days
            ;;
    esac
}

create_ticket() {
    local vulnerability="$1"
    local assignee="$2"
    local priority="$3"
    local sla_hours="$4"
    
    local vuln_id=$(uuidgen 2>/dev/null || echo "vuln-$(date +%s)")
    local severity=$(echo "$vulnerability" | jq -r '.severity' 2>/dev/null || echo "Unknown")
    local title=$(echo "$vulnerability" | jq -r '.title // .alert // .rule // "Security Issue"' 2>/dev/null)
    local description=$(echo "$vulnerability" | jq -r '.description // .details // "No description available"' 2>/dev/null)
    
    local ticket_file="$WORKFLOWS_DIR/ticket-$vuln_id.json"
    
    cat > "$ticket_file" << EOF
{
  "ticket_id": "$vuln_id",
  "created_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "severity": "$severity",
  "priority": "$priority",
  "title": "$title",
  "description": "$description",
  "assignee": "$assignee",
  "sla_hours": $sla_hours,
  "status": "open",
  "estimated_effort": "unknown",
  "remediation_guidance": "See security report for details",
  "references": [],
  "comments": [
    {
      "author": "security-scanner",
      "timestamp": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
      "message": "Ticket created automatically by security scanner"
    }
  ]
}
EOF
    
    log "${GREEN}Created ticket: $vuln_id ($severity - $title)${NC}"
    echo "$vuln_id"
}

create_jira_ticket() {
    local vulnerability="$1"
    local jira_url=$(get_config_value "remediation.integration.jira.url" "")
    local jira_project=$(get_config_value "remediation.integration.jira.project_key" "SEC")
    
    if [[ -z "$jira_url" ]]; then
        return 1
    fi
    
    # This would require proper authentication
    log "${BLUE}Creating Jira ticket (implementation needed)${NC}"
    
    # Example Jira API call structure
    local severity=$(echo "$vulnerability" | jq -r '.severity' 2>/dev/null || echo "Low")
    local title=$(echo "$vulnerability" | jq -r '.title // .alert' 2>/dev/null || echo "Security Issue")
    
    cat > "$WORKFLOWS_DIR/jira-ticket-example.json" << EOF
{
  "fields": {
    "project": {
      "key": "$jira_project"
    },
    "summary": "[$severity] $title",
    "description": "Security vulnerability detected during automated scan",
    "issuetype": {
      "name": "Security"
    },
    "priority": {
      "name": "$(assign_priority "$severity")"
    }
  }
}
EOF
    
    return 0
}

send_email_alert() {
    local vulnerability="$1"
    local severity="$2"
    local ticket_id="$3"
    
    local smtp_server=$(get_config_value "remediation.integration.email.smtp_server" "")
    local smtp_port=$(get_config_value "remediation.integration.email.smtp_port" "587")
    local from_addr=$(get_config_value "remediation.integration.email.from_address" "security-bot@example.com")
    local to_addrs=$(get_config_value "remediation.integration.email.to_addresses[0]" "security-team@example.com")
    
    if [[ -z "$smtp_server" ]]; then
        log "${YELLOW}Email not configured, skipping${NC}"
        return 1
    fi
    
    local title=$(echo "$vulnerability" | jq -r '.title // .alert' 2>/dev/null || echo "Security Issue")
    local description=$(echo "$vulnerability" | jq -r '.description // .details' 2>/dev/null || echo "No description")
    
    local subject="[$severity] Security Vulnerability: $title"
    local body="
Security Vulnerability Alert
============================

Severity: $severity
Ticket ID: $ticket_id
Title: $title

Description:
$description

Time: $(date)
Status: Open

Please review and take appropriate action.

---
Automated Security Scanner
"
    
    log "${BLUE}Sending email alert to $to_addrs${NC}"
    
    # Use mail command or sendmail if available
    if command -v mail &> /dev/null; then
        echo "$body" | mail -s "$subject" "$to_addrs"
    elif command -v sendmail &> /dev/null; then
        {
            echo "To: $to_addrs"
            echo "From: $from_addr"
            echo "Subject: $subject"
            echo ""
            echo "$body"
        } | sendmail "$to_addrs"
    else
        log "${YELLOW}mail/sendmail not available, cannot send email${NC}"
        return 1
    fi
    
    log "${GREEN}Email alert sent${NC}"
    return 0
}

send_slack_alert() {
    local vulnerability="$1"
    local severity="$2"
    local ticket_id="$3"
    
    local slack_webhook=$(get_config_value "remediation.integration.slack.webhook_url" "")
    local slack_channel=$(get_config_value "remediation.integration.slack.channel" "#security")
    
    if [[ -z "$slack_webhook" ]]; then
        return 1
    fi
    
    local title=$(echo "$vulnerability" | jq -r '.title // .alert' 2>/dev/null || echo "Security Issue")
    local color=$(case "$severity" in
        CRITICAL) echo "danger" ;;
        HIGH) echo "warning" ;;
        MEDIUM) echo "#ff9900" ;;
        *) echo "#36a64f" ;;
    esac)
    
    local payload=$(cat << EOF
{
  "channel": "$slack_channel",
  "username": "SecurityBot",
  "icon_emoji": ":warning:",
  "attachments": [
    {
      "color": "$color",
      "title": "Security Vulnerability - $severity",
      "title_link": "file://$WORKFLOWS_DIR/ticket-$ticket_id.json",
      "text": "$title",
      "fields": [
        {
          "title": "Severity",
          "value": "$severity",
          "short": true
        },
        {
          "title": "Ticket ID",
          "value": "$ticket_id",
          "short": true
        }
      ],
      "footer": "Security Scanner",
      "ts": $(date +%s)
    }
  ]
}
EOF
)
    
    log "${BLUE}Sending Slack alert to $slack_channel${NC}"
    
    if curl -s -X POST -H 'Content-type: application/json' \
        --data "$payload" "$slack_webhook" > /dev/null 2>&1; then
        log "${GREEN}Slack alert sent${NC}"
        return 0
    else
        log "${YELLOW}Failed to send Slack alert${NC}"
        return 1
    fi
}

create_github_issue() {
    local vulnerability="$1"
    local severity="$2"
    local ticket_id="$3"
    
    local github_token=$(get_config_value "integrations.github.token" "")
    local github_repo=$(get_config_value "integrations.github.repository" "")
    
    if [[ -z "$github_token" || -z "$github_repo" ]]; then
        return 1
    fi
    
    local title=$(echo "$vulnerability" | jq -r '.title // .alert' 2>/dev/null || echo "Security Issue")
    local description=$(echo "$vulnerability" | jq -r '.description // .details' 2>/dev/null || echo "No description available")
    
    log "${BLUE}Creating GitHub issue (implementation needed)${NC}"
    
    # This would require the GitHub API
    cat > "$WORKFLOWS_DIR/github-issue-example.json" << EOF
{
  "title": "[$severity] $title",
  "body": "Security vulnerability detected:\n\n$description\n\nSeverity: $severity\nTicket ID: $ticket_id\n\nPlease review.",
  "labels": ["security", "vulnerability", "$severity"]
}
EOF
    
    return 0
}

attempt_auto_remediation() {
    local vulnerability="$1"
    local auto_enabled=$(get_config_bool "remediation.auto_remediation.enabled" "false")
    local max_severity=$(get_config_value "remediation.auto_remediation.max_severity_for_auto" "LOW")
    
    if [[ "$auto_enabled" != "true" ]]; then
        return 0
    fi
    
    local severity=$(categorize_vulnerability "$(echo "$vulnerability" | jq -r '.severity' 2>/dev/null)" "")
    
    # Only attempt auto-remediation for low/medium severity
    if [[ "$severity" == "HIGH" || "$severity" == "CRITICAL" ]]; then
        log "${YELLOW}Skipping auto-remediation for $severity vulnerability${NC}"
        return 0
    fi
    
    local type=$(echo "$vulnerability" | jq -r '.type // .source' 2>/dev/null || echo "unknown")
    
    case "$type" in
        dependency|npm|pip)
            log "${BLUE}Attempting automatic dependency update${NC}"
            attempt_dependency_update "$vulnerability"
            ;;
        container|docker)
            log "${BLUE}Recommending container image update${NC}"
            recommend_container_update "$vulnerability"
            ;;
        secret)
            log "${BLUE}Auto-remediation not applicable for secrets${NC}"
            ;;
        *)
            log "${YELLOW}No auto-remediation available for this vulnerability type${NC}"
            ;;
    esac
}

attempt_dependency_update() {
    local vulnerability="$1"
    
    local package_name=$(echo "$vulnerability" | jq -r '.module_name // .pkg_name // .package' 2>/dev/null || echo "")
    local severity=$(echo "$vulnerability" | jq -r '.severity' 2>/dev/null || echo "unknown")
    
    if [[ -z "$package_name" ]]; then
        return 1
    fi
    
    log "Attempting to update package: $package_name"
    
    # npm update
    if [[ -f "package.json" ]] && command -v npm &> /dev/null; then
        log "Running npm update $package_name"
        npm update "$package_name" --save 2>&1 | tee "$WORKFLOWS_DIR/npm-update.log" || true
    fi
    
    # pip install --upgrade
    if [[ -f "requirements.txt" ]] && command -v pip &> /dev/null; then
        log "Running pip install --upgrade $package_name"
        pip install --upgrade "$package_name" 2>&1 | tee "$WORKFLOWS_DIR/pip-update.log" || true
    fi
    
    # Re-scan after update
    log "${BLUE}Package update attempted. Re-scanning recommended.${NC}"
    
    return 0
}

recommend_container_update() {
    local vulnerability="$1"
    
    local image_name=$(echo "$vulnerability" | jq -r '.image // .repo_tags[0]' 2>/dev/null || echo "unknown")
    local vuln_package=$(echo "$vulnerability" | jq -r '.pkg_name' 2>/dev/null || echo "unknown")
    
    log "Container vulnerability detected in: $image_name"
    log "Affected package: $vuln_package"
    
    log "${YELLOW}Manual action required: Update container image to latest version${NC}"
    
    return 0
}

generate_remediation_summary() {
    local output_file="$WORKFLOWS_DIR/remediation-summary.json"
    
    local total_tickets=0
    local tickets_dir="$WORKFLOWS_DIR"
    
    if [[ -d "$tickets_dir" ]]; then
        total_tickets=$(find "$tickets_dir" -name "ticket-*.json" | wc -l)
    fi
    
    cat > "$output_file" << EOF
{
  "generated_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "total_vulnerabilities": $total_tickets,
  "tickets_created": $total_tickets,
  "tickets_closed": 0,
  "breakdown": {
    "critical": 0,
    "high": 0,
    "medium": 0,
    "low": 0
  },
  "remediation_actions": [
    "Review all tickets and prioritize based on severity",
    "Implement fixes following security best practices",
    "Update dependencies and containers",
    "Re-scan after remediation",
    "Close tickets upon verification"
  ],
  "next_steps": [
    "Assign tickets to development team",
    "Schedule remediation within SLA deadlines",
    "Test fixes in staging environment",
    "Deploy to production after testing",
    "Verify fixes with follow-up scans"
  ]
}
EOF
    
    log "${GREEN}Remediation summary generated: $output_file${NC}"
}

main() {
    mkdir -p "$WORKFLOWS_DIR" "$ALERTS_DIR"
    
    log "${GREEN}=== Vulnerability Remediation Workflows ===${NC}"
    
    if ! check_prerequisites; then
        log "${YELLOW}Some tools missing, continuing anyway${NC}"
    fi
    
    local ticket_count=0
    local alert_count=0
    
    # Process all security reports
    for report in "$REPORTS_DIR"/*-report.json; do
        if [[ -f "$report" ]]; then
            log "${BLUE}Processing report: $report${NC}"
            
            # Load vulnerabilities
            local vulnerabilities=$(load_vulnerability_data "$report")
            
            if [[ "$vulnerabilities" != "[]" ]]; then
                # Process each vulnerability
                echo "$vulnerabilities" | jq -c '.[]' 2>/dev/null | while IFS= read -r vuln; do
                    local severity=$(categorize_vulnerability "$(echo "$vuln" | jq -r '.severity' 2>/dev/null)" "")
                    local priority=$(assign_priority "$severity")
                    local sla_hours=$(get_sla_hours "$severity")
                    
                    # Get assignee based on severity
                    local assignee="security-team@example.com"
                    case "$severity" in
                        CRITICAL) assignee=$(get_config_value "remediation.workflow_triggers.[0].assignee" "security-team@example.com") ;;
                        HIGH) assignee=$(get_config_value "remediation.workflow_triggers.[1].assignee" "security-team@example.com") ;;
                        MEDIUM) assignee=$(get_config_value "remediation.workflow_triggers.[2].assignee" "dev-team@example.com") ;;
                        LOW) assignee=$(get_config_value "remediation.workflow_triggers.[3].assignee" "dev-team@example.com") ;;
                    esac
                    
                    # Create ticket
                    local ticket_id=$(create_ticket "$vuln" "$assignee" "$priority" "$sla_hours")
                    ticket_count=$((ticket_count + 1))
                    
                    # Send alerts
                    if get_config_bool "alerting.real_time.enabled" "true"; then
                        send_email_alert "$vuln" "$severity" "$ticket_id" && alert_count=$((alert_count + 1))
                        send_slack_alert "$vuln" "$severity" "$ticket_id"
                        create_jira_ticket "$vuln" "$severity" "$ticket_id"
                        create_github_issue "$vuln" "$severity" "$ticket_id"
                    fi
                    
                    # Attempt auto-remediation if applicable
                    attempt_auto_remediation "$vuln"
                done
            fi
        fi
    done
    
    # Generate remediation summary
    generate_remediation_summary
    
    log "${GREEN}=== Remediation Summary ===${NC}"
    log "Tickets created: $ticket_count"
    log "Alerts sent: $alert_count"
    log "${GREEN}Vulnerability remediation workflows completed${NC}"
}

main "$@"
