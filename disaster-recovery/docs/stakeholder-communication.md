# Stakeholder Communication Plan Templates

**Document Version:** 1.0  
**Last Updated:** 2025-10-30  
**Owner:** Communications Team  
**Review Frequency:** Quarterly  
**Distribution:** All Disaster Recovery Stakeholders  

## Executive Summary

This document provides comprehensive communication templates and procedures for maintaining stakeholder engagement throughout disaster recovery operations, ensuring transparency, trust, and coordinated response.

## Table of Contents

1. [Communication Framework](#communication-framework)
2. [Stakeholder Analysis](#stakeholder-analysis)
3. [Communication Templates](#communication-templates)
4. [Alert and Notification Procedures](#alert-and-notification-procedures)
5. [Status Update Templates](#status-update-templates)
6. [Post-Incident Communications](#post-incident-communications)
7. [Executive Briefings](#executive-briefings)
8. [Customer Communications](#customer-communications)
9. [Media Relations](#media-relations)
10. [Communication Channels](#communication-channels)

## Communication Framework

### Communication Objectives

- **Transparency:** Keep stakeholders informed of DR progress and status
- **Trust:** Maintain confidence through timely and accurate communications
- **Coordination:** Enable informed decision-making across all teams
- **Compliance:** Meet regulatory and contractual communication requirements
- **Support:** Provide necessary information for stakeholder actions

### Communication Principles

1. **Speed:** Deliver initial notification within 15 minutes of incident detection
2. **Accuracy:** Verify all information before distribution
3. **Consistency:** Ensure unified messaging across all channels
4. **Frequency:** Provide regular updates based on incident severity
5. **Accessibility:** Make information available through multiple channels

### Communication Hierarchy

```
                    CEO/President
                         |
              Chief Information Officer
                         |
                   DR Commander
                         |
        ┌────────────────┼────────────────┐
        |                |                |
    Technical Lead   Communications   Business Units
        |                Lead
    Infrastructure      |
    Database        Customer Support
    Security      External Relations
```

## Stakeholder Analysis

### Internal Stakeholders

| Stakeholder Group | Interest Level | Influence Level | Communication Priority |
|-------------------|----------------|-----------------|------------------------|
| **Executive Leadership** | High | High | Critical |
| **Board of Directors** | High | High | Critical |
| **IT Leadership** | High | High | Critical |
| **Operations Teams** | High | Medium | High |
| **Business Units** | Medium | Medium | High |
| **Compliance/Legal** | High | High | Critical |
| **HR** | Medium | Low | Medium |
| **Finance** | Medium | Low | Medium |

### External Stakeholders

| Stakeholder Group | Interest Level | Influence Level | Communication Priority |
|-------------------|----------------|-----------------|------------------------|
| **Customers** | High | High | Critical |
| **Regulatory Bodies** | High | High | Critical |
| **Partners/Vendors** | Medium | Medium | High |
| **Media** | High | Medium | High |
| **Shareholders** | High | High | Critical |
| **Competitors** | Low | Low | Low |
| **General Public** | Medium | Low | Medium |

### Communication Matrix

```python
#!/usr/bin/env python3
"""
Stakeholder Communication Matrix Management
"""
import json
from datetime import datetime

class StakeholderCommunicationMatrix:
    def __init__(self):
        self.stakeholders = self.load_stakeholder_data()
        self.communication_channels = {
            'executive': ['email', 'sms', 'phone', 'slack'],
            'technical': ['email', 'slack', 'teams', 'phone'],
            'customer': ['email', 'website', 'social_media', 'sms'],
            'regulatory': ['email', 'formal_letter', 'phone', 'portal'],
            'media': ['press_release', 'social_media', 'website']
        }
    
    def load_stakeholder_data(self):
        """Load stakeholder contact information"""
        return {
            "internal": {
                "executives": {
                    "ceo": {
                        "name": "Jane Smith",
                        "email": "jane.smith@company.com",
                        "phone": "+1-555-0101",
                        "backup": "cto@company.com",
                        "notification_priority": 1
                    },
                    "cto": {
                        "name": "John Doe",
                        "email": "john.doe@company.com",
                        "phone": "+1-555-0102",
                        "backup": "cio@company.com",
                        "notification_priority": 2
                    }
                },
                "it_leadership": {
                    "cio": {
                        "name": "Sarah Johnson",
                        "email": "sarah.johnson@company.com",
                        "phone": "+1-555-0103",
                        "backup": "it_manager@company.com",
                        "notification_priority": 2
                    },
                    "ciso": {
                        "name": "Mike Wilson",
                        "email": "mike.wilson@company.com",
                        "phone": "+1-555-0104",
                        "backup": "security_manager@company.com",
                        "notification_priority": 2
                    }
                }
            },
            "external": {
                "customers": {
                    "enterprise_accounts": {
                        "primary_contact": "accounts@company.com",
                        "notification_threshold": "critical",
                        "update_frequency": "every_30_minutes"
                    },
                    "individual_customers": {
                        "notification_method": "website_status_page",
                        "notification_threshold": "high",
                        "update_frequency": "hourly"
                    }
                },
                "regulators": {
                    "sec": {
                        "contact": "reporting@sec.gov",
                        "notification_deadline": "72_hours",
                        "required_format": "formal_report"
                    },
                    "gdpr_authority": {
                        "contact": "dpo@company.com",
                        "notification_deadline": "72_hours",
                        "required_format": "breach_notification"
                    }
                }
            }
        }
    
    def get_communication_plan(self, incident_severity, stakeholder_group):
        """Get communication plan for specific stakeholder group"""
        
        plans = {
            'critical': {
                'initial_notification': 'immediate',
                'update_frequency': 'every_15_minutes',
                'channels': self.communication_channels.get(stakeholder_group, ['email']),
                'escalation_time': '15_minutes'
            },
            'high': {
                'initial_notification': 'within_30_minutes',
                'update_frequency': 'every_30_minutes',
                'channels': self.communication_channels.get(stakeholder_group, ['email']),
                'escalation_time': '1_hour'
            },
            'medium': {
                'initial_notification': 'within_1_hour',
                'update_frequency': 'every_2_hours',
                'channels': ['email'],
                'escalation_time': '4_hours'
            },
            'low': {
                'initial_notification': 'within_4_hours',
                'update_frequency': 'daily',
                'channels': ['email'],
                'escalation_time': '24_hours'
            }
        }
        
        return plans.get(incident_severity, plans['medium'])
```

## Communication Templates

### Initial Incident Notification

**Internal Stakeholders - Critical Incident**
```html
<!DOCTYPE html>
<html>
<head>
    <title>CRITICAL: System Outage Notification</title>
    <style>
        .header { background-color: #dc3545; color: white; padding: 20px; }
        .content { padding: 20px; font-family: Arial, sans-serif; }
        .alert { background-color: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; margin: 10px 0; }
        .footer { background-color: #f8f9fa; padding: 15px; text-align: center; }
        .contact-info { background-color: #e9ecef; padding: 10px; margin: 10px 0; }
    </style>
</head>
<body>
    <div class="header">
        <h1>🚨 CRITICAL SYSTEM INCIDENT</h1>
        <h2>Immediate Attention Required</h2>
    </div>
    
    <div class="content">
        <div class="alert">
            <strong>INCIDENT DETECTED:</strong> {{incident_id}}<br>
            <strong>TIME:</strong> {{incident_detection_time}}<br>
            <strong>SEVERITY:</strong> {{severity_level}}<br>
            <strong>ESTIMATED IMPACT:</strong> {{business_impact}}
        </div>
        
        <h3>Situation Summary</h3>
        <p>{{incident_summary}}</p>
        
        <h3>Current Status</h3>
        <ul>
            <li>🔴 Primary systems: {{primary_system_status}}</li>
            <li>🟡 Backup systems: {{backup_system_status}}</li>
            <li>🟢 DR site: {{dr_site_status}}</li>
        </ul>
        
        <h3>Immediate Actions</h3>
        <ol>
            <li>DR team activated at {{dr_activation_time}}</li>
            <li>Incident commander: {{incident_commander}}</li>
            <li>Next update scheduled: {{next_update_time}}</li>
        </ol>
        
        <h3>Expected Timeline</h3>
        <p><strong>Initial Recovery:</strong> {{initial_recovery_timeframe}}</p>
        <p><strong>Full Service Restoration:</strong> {{full_recovery_timeframe}}</p>
        
        <div class="contact-info">
            <strong>Incident Commander:</strong> {{incident_commander}}<br>
            <strong>Emergency Hotline:</strong> +1-555-DR-HELP<br>
            <strong>Status Page:</strong> https://status.company.com<br>
            <strong>Slack Channel:</strong> #incident-{{incident_id}}
        </div>
    </div>
    
    <div class="footer">
        <p>This is an automated notification. Please do not reply to this message.</p>
        <p>For real-time updates, visit: https://status.company.com/incident/{{incident_id}}</p>
    </div>
</body>
</html>
```

**External Customers - Service Disruption**
```html
<!DOCTYPE html>
<html>
<head>
    <title>Service Status Update</title>
    <style>
        .header { background-color: #007bff; color: white; padding: 20px; }
        .content { padding: 20px; font-family: Arial, sans-serif; }
        .status-banner { background-color: #ffc107; padding: 15px; text-align: center; font-weight: bold; }
        .impact-section { background-color: #f8f9fa; padding: 15px; margin: 10px 0; }
        .footer { background-color: #f8f9fa; padding: 15px; text-align: center; }
    </style>
</head>
<body>
    <div class="header">
        <h1>Service Status Update</h1>
        <p>We want to keep you informed about our service status</p>
    </div>
    
    <div class="status-banner">
        ⚠️ SERVICE DISRUPTION IN PROGRESS
    </div>
    
    <div class="content">
        <h2>Service Issue Notification</h2>
        <p><strong>Started:</strong> {{incident_start_time}}</p>
        <p><strong>Status:</strong> {{current_status}}</p>
        <p><strong>Affected Services:</strong> {{affected_services}}</p>
        
        <div class="impact-section">
            <h3>Impact on Your Service</h3>
            <p>{{customer_impact_description}}</p>
            
            <h4>What this means for you:</h4>
            <ul>
                {{#customer_impacts}}
                <li>{{impact_description}}</li>
                {{/customer_impacts}}
            </ul>
        </div>
        
        <h3>What We're Doing</h3>
        <ol>
            {{#actions_taken}}
            <li>{{action_description}}</li>
            {{/actions_taken}}
        </ol>
        
        <h3>Next Steps</h3>
        <p>{{next_steps_description}}</p>
        
        <p><strong>Next Update:</strong> {{next_update_time}}</p>
        
        <div style="background-color: #d4edda; padding: 15px; margin: 20px 0;">
            <h4>💡 How You Can Help</h4>
            <ul>
                <li>No immediate action required from you</li>
                <li>We'll automatically retry any failed transactions</li>
                <li>Check this page for updates</li>
                <li>Contact support if you have urgent needs: 1-800-SUPPORT</li>
            </ul>
        </div>
    </div>
    
    <div class="footer">
        <p>Thank you for your patience. We're working to restore full service as quickly as possible.</p>
        <p><strong>Support:</strong> 1-800-SUPPORT | <strong>Email:</strong> support@company.com</p>
    </div>
</body>
</html>
```

### Status Update Templates

**Technical Team Status Update**
```markdown
# DR Status Update - {{incident_id}}

**Update Time:** {{update_time}}  
**Duration:** {{incident_duration}}  
**Status:** {{current_status}}

## Executive Summary
{{executive_summary}}

## Technical Details

### Systems Status
| Component | Status | Impact | Recovery ETA |
|-----------|--------|--------|--------------|
{{#system_status}}
| {{component_name}} | {{status}} | {{impact_level}} | {{recovery_eta}} |
{{/system_status}}

### Progress Since Last Update
{{#progress_updates}}
- {{progress_item}}
{{/progress_updates}}

### Issues Encountered
{{#current_issues}}
- **{{issue_name}}** ({{severity}}): {{description}}
  - *Action:* {{action_taken}}
  - *ETA:* {{resolution_eta}}
{{/current_issues}}

### Resources Deployed
- **Personnel:** {{personnel_count}} team members
- **Systems:** {{systems_involved}}
- **Vendors:** {{external_support}}

### Next 24 Hours Plan
{{#next_24h_plan}}
1. {{plan_item}}
{{/next_24h_plan}}

## Metrics
- **RTO Progress:** {{rto_progress_percent}}% (Target: {{rto_target}})
- **Customer Impact:** {{affected_customers}} customers
- **Revenue Impact:** ${{revenue_impact_estimate}} (estimated)

## Communications Sent
- Internal: {{internal_communications_count}} updates
- Customer: {{customer_communications_count}} notifications
- Regulatory: {{regulatory_communications_count}} reports

**Prepared by:** {{incident_commander}}  
**Next Update:** {{next_update_time}}
```

**Executive Briefing Template**
```markdown
# Executive Briefing: {{incident_name}}

**Date:** {{briefing_date}}  
**Time:** {{briefing_time}}  
**Presenter:** {{presenter_name}}  
**Audience:** {{audience}}

## Incident Overview

### Quick Facts
- **Incident ID:** {{incident_id}}
- **Start Time:** {{incident_start}}
- **Current Duration:** {{incident_duration}}
- **Severity Level:** {{severity_level}}
- **Incident Commander:** {{incident_commander}}

### Business Impact
- **Revenue Impact:** ${{revenue_impact}} ({{impact_duration}})
- **Customer Impact:** {{affected_customers}} customers affected
- **Reputational Risk:** {{reputational_assessment}}
- **Regulatory Implications:** {{regulatory_impact}}

## Current Situation

### What's Working
{{#working_systems}}
- {{system_name}}: {{status_description}}
{{/working_systems}}

### What's Not Working
{{#affected_systems}}
- {{system_name}}: {{impact_description}}
{{/affected_systems}}

### Recovery Progress
- **RTO Target:** {{rto_target}}
- **Current Progress:** {{current_progress_percent}}%
- **Estimated Completion:** {{recovery_completion_eta}}

## Key Decisions Made
{{#key_decisions}}
1. **{{decision_title}}** ({{decision_time}})
   - Rationale: {{decision_rationale}}
   - Impact: {{decision_impact}}
{{/key_decisions}}

## Resource Commitment
- **Personnel:** {{total_personnel}} people across {{team_count}} teams
- **Estimated Cost:** ${{response_cost_estimate}}
- **External Support:** {{external_support_vendors}}

## Communications
- **Internal Updates:** {{internal_update_count}}
- **Customer Notifications:** {{customer_notification_count}}
- **Media Handling:** {{media_mentions}}
- **Regulatory Reporting:** {{regulatory_reports_sent}}

## Risks and Concerns
{{#identified_risks}}
- **{{risk_name}}** ({{probability}} probability, {{impact}} impact)
  - Mitigation: {{mitigation_plan}}
{{/identified_risks}}

## Immediate Decisions Needed
{{#decisions_needed}}
1. **{{decision_needed}}**
   - Options: {{available_options}}
   - Deadline: {{decision_deadline}}
   - Recommender: {{recommending_team}}
{{/decisions_needed}}

## Next Steps
{{#next_steps}}
1. {{next_step_description}} (Owner: {{owner}}, Due: {{due_date}})
{{/next_steps}}

## Appendix
- Technical Details: [Link to detailed report]
- Customer Impact Analysis: [Link to analysis]
- Financial Impact Report: [Link to report]

---
**Prepared by:** {{presenter_name}}  
**Next Briefing:** {{next_briefing_time}}
```

## Alert and Notification Procedures

### Automated Alert System

```bash
#!/bin/bash
# Automated Alert and Notification System

send_incident_alert() {
    local incident_id="$1"
    local severity="$2"
    local alert_type="$3"
    local message="$4"
    
    log "Sending $severity $alert_type alert for incident $incident_id"
    
    # Determine notification channels based on severity
    case "$severity" in
        "critical")
            send_all_channels_alert "$incident_id" "$alert_type" "$message"
            ;;
        "high")
            send_priority_channels_alert "$incident_id" "$alert_type" "$message"
            ;;
        "medium"|"low")
            send_email_alert "$incident_id" "$alert_type" "$message"
            ;;
    esac
}

send_all_channels_alert() {
    local incident_id="$1"
    local alert_type="$2"
    local message="$3"
    
    # Send to Slack
    send_slack_alert "$incident_id" "$alert_type" "$message"
    
    # Send SMS
    send_sms_alert "$incident_id" "$alert_type" "$message"
    
    # Send email
    send_email_alert "$incident_id" "$alert_type" "$message"
    
    # Page on-call engineer
    send_pagerduty_alert "$incident_id" "$alert_type" "$message"
    
    # Send voice call
    send_voice_alert "$incident_id" "$alert_type" "$message"
    
    log "All channels alert sent for incident $incident_id"
}

send_slack_alert() {
    local incident_id="$1"
    local alert_type="$2"
    local message="$3"
    
    local severity_emoji=""
    local severity_color=""
    
    case "$alert_type" in
        "critical")
            severity_emoji="🚨"
            severity_color="danger"
            ;;
        "high")
            severity_emoji="⚠️"
            severity_color="warning"
            ;;
        "medium")
            severity_emoji="ℹ️"
            severity_color="good"
            ;;
    esac
    
    local slack_payload=$(cat <<EOF
{
  "channel": "#dr-incidents",
  "username": "DR-Alert-Bot",
  "icon_emoji": ":rotating_light:",
  "attachments": [
    {
      "color": "$severity_color",
      "title": "${severity_emoji} DR Incident: $incident_id",
      "text": "$message",
      "fields": [
        {
          "title": "Severity",
          "value": "$alert_type",
          "short": true
        },
        {
          "title": "Time",
          "value": "$(date)",
          "short": true
        }
      ],
      "actions": [
        {
          "type": "button",
          "text": "View Status Page",
          "url": "https://status.company.com/incident/$incident_id"
        },
        {
          "type": "button",
          "text": "Join War Room",
          "url": "https://company.zoom.us/j/war-room-$incident_id"
        }
      ]
    }
  ]
}
EOF
)
    
    curl -X POST -H 'Content-type: application/json' \
        --data "$slack_payload" \
        "$SLACK_WEBHOOK_URL"
}

send_sms_alert() {
    local incident_id="$1"
    local alert_type="$2"
    local message="$3"
    
    # SMS message (limited to 160 characters)
    local sms_message="DR Alert $alert_type: $incident_id - $message. Details: https://status.company.com/$incident_id"
    
    # Send to primary contacts
    for contact in "${SMS_CONTACTS[@]}"; do
        curl -X POST \
            -H "Authorization: Bearer $SMS_API_TOKEN" \
            -d "to=$contact" \
            -d "from=DR-Alerts" \
            -d "body=$sms_message" \
            "https://api.sms-provider.com/v1/messages"
    done
}

send_pagerduty_alert() {
    local incident_id="$1"
    local alert_type="$2"
    local message="$3"
    
    local severity_mapping=("" "info" "warning" "error" "critical")
    local severity="${severity_mapping[$alert_type]}"
    
    curl -X POST -H 'Content-Type: application/json' \
        -d "{
            \"routing_key\": \"$PAGERDUTY_ROUTING_KEY\",
            \"event_action\": \"trigger\",
            \"dedup_key\": \"$incident_id\",
            \"payload\": {
                \"summary\": \"$message\",
                \"severity\": \"$severity\",
                \"source\": \"dr-alert-system\",
                \"component\": \"disaster-recovery\",
                \"group\": \"infrastructure\",
                \"class\": \"service_outage\",
                \"custom_details\": {
                    \"incident_id\": \"$incident_id\",
                    \"alert_type\": \"$alert_type\",
                    \"timestamp\": \"$(date -I)\"
                }
            }
        }" \
        "https://events.pagerduty.com/v2/enqueue"
}
```

### Notification Schedule

```yaml
notification_schedule:
  critical_incident:
    initial_notification: "immediate"
    update_frequency: "15_minutes"
    channels: ["slack", "sms", "email", "pagerduty", "voice"]
    stakeholders:
      - executives
      - it_leadership
      - incident_response_team
      - on_call_engineers
    
  high_severity:
    initial_notification: "within_30_minutes"
    update_frequency: "30_minutes"
    channels: ["slack", "email", "pagerduty"]
    stakeholders:
      - it_leadership
      - incident_response_team
      - business_unit_leads
    
  medium_severity:
    initial_notification: "within_1_hour"
    update_frequency: "2_hours"
    channels: ["slack", "email"]
    stakeholders:
      - incident_response_team
      - relevant_teams
    
  low_severity:
    initial_notification: "within_4_hours"
    update_frequency: "daily"
    channels: ["email"]
    stakeholders:
      - incident_response_team
```

## Status Update Templates

### Customer-Facing Status Page Updates

```html
<!DOCTYPE html>
<html>
<head>
    <title>Service Status - {{service_name}}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
        .status-header { background-color: #{{status_color}}; color: white; padding: 20px; text-align: center; }
        .status-indicator { display: inline-block; width: 20px; height: 20px; border-radius: 50%; margin-right: 10px; }
        .operational { background-color: #28a745; }
        .degraded { background-color: #ffc107; }
        .partial_outage { background-color: #fd7e14; }
        .major_outage { background-color: #dc3545; }
        .timeline { border-left: 3px solid #dee2e6; margin-left: 20px; padding-left: 20px; }
        .timeline-item { margin-bottom: 20px; padding: 15px; background-color: #f8f9fa; border-radius: 5px; }
        .timeline-time { font-weight: bold; color: #6c757d; font-size: 0.9em; }
    </style>
</head>
<body>
    <div class="status-header">
        <h1>
            <span class="status-indicator {{#if is_major_outage}}major_outage{{/if}}"></span>
            Service Status: {{service_name}}
        </h1>
        <p>{{status_message}}</p>
        <p><small>Last Updated: {{last_updated}}</small></p>
    </div>
    
    <div style="padding: 20px;">
        <h2>Current Status by Service</h2>
        <table style="width: 100%; border-collapse: collapse;">
            <thead>
                <tr style="background-color: #f8f9fa;">
                    <th style="padding: 10px; text-align: left; border-bottom: 2px solid #dee2e6;">Service</th>
                    <th style="padding: 10px; text-align: left; border-bottom: 2px solid #dee2e6;">Status</th>
                    <th style="padding: 10px; text-align: left; border-bottom: 2px solid #dee2e6;">Uptime (30 days)</th>
                </tr>
            </thead>
            <tbody>
                {{#services}}
                <tr>
                    <td style="padding: 10px; border-bottom: 1px solid #dee2e6;">{{service_name}}</td>
                    <td style="padding: 10px; border-bottom: 1px solid #dee2e6;">
                        <span class="status-indicator {{status_class}}"></span>
                        {{status_text}}
                    </td>
                    <td style="padding: 10px; border-bottom: 1px solid #dee2e6;">{{uptime_percentage}}%</td>
                </tr>
                {{/services}}
            </tbody>
        </table>
        
        <h2>Incident Timeline</h2>
        <div class="timeline">
            {{#incident_updates}}
            <div class="timeline-item">
                <div class="timeline-time">{{update_time}}</div>
                <div>{{update_message}}</div>
                {{#if technical_details}}
                <details>
                    <summary>Technical Details</summary>
                    <pre>{{technical_details}}</pre>
                </details>
                {{/if}}
            </div>
            {{/incident_updates}}
        </div>
        
        <h2>Subscribe to Updates</h2>
        <form style="margin: 20px 0;">
            <input type="email" placeholder="Enter your email" style="padding: 10px; width: 300px;">
            <button type="submit" style="padding: 10px 20px; background-color: #007bff; color: white; border: none;">Subscribe</button>
        </form>
    </div>
</body>
</html>
```

## Post-Incident Communications

### Post-Mortem Report Template

```markdown
# Post-Incident Report: {{incident_name}}

**Report Date:** {{report_date}}  
**Incident ID:** {{incident_id}}  
**Incident Duration:** {{total_duration}}  
**Severity:** {{severity_level}}  

## Executive Summary

{{executive_summary}}

## Incident Timeline

| Time | Event | Action Taken | Impact |
|------|-------|--------------|---------|
{{#timeline}}
| {{time}} | {{event}} | {{action}} | {{impact}} |
{{/timeline}}

## Root Cause Analysis

### Primary Cause
{{primary_cause}}

### Contributing Factors
{{#contributing_factors}}
- {{factor}}
{{/contributing_factors}}

### What Went Wrong
{{what_went_wrong}}

### What Went Right
{{what_went_right}}

## Impact Assessment

### Business Impact
- **Revenue Impact:** ${{revenue_impact}}
- **Customer Impact:** {{affected_customers}} customers
- **Reputational Impact:** {{reputational_impact}}
- **Regulatory Impact:** {{regulatory_impact}}

### System Performance
- **Availability:** {{uptime_before}}% → {{uptime_during}}% → {{uptime_after}}%
- **Performance Degradation:** {{performance_impact}}
- **Data Loss:** {{data_loss}}
- **Recovery Time:** {{actual_recovery_time}} (Target: {{target_recovery_time}})

## Response Effectiveness

### Strengths
{{#strengths}}
- {{strength}}
{{/strengths}}

### Areas for Improvement
{{#improvements}}
- {{improvement_area}}
{{/improvements}}

## Action Items

### Immediate Actions (0-30 days)
{{#immediate_actions}}
1. **{{action}}**
   - Owner: {{owner}}
   - Due Date: {{due_date}}
   - Status: {{status}}
{{/immediate_actions}}

### Short-term Actions (30-90 days)
{{#short_term_actions}}
1. **{{action}}**
   - Owner: {{owner}}
   - Due Date: {{due_date}}
   - Status: {{status}}
{{/short_term_actions}}

### Long-term Actions (90+ days)
{{#long_term_actions}}
1. **{{action}}**
   - Owner: {{owner}}
   - Due Date: {{due_date}}
   - Status: {{status}}
{{/long_term_actions}}

## Lessons Learned

### Technical Lessons
{{#technical_lessons}}
- {{lesson}}
{{/technical_lessons}}

### Process Lessons
{{#process_lessons}}
- {{lesson}}
{{/process_lessons}}

### Communication Lessons
{{#communication_lessons}}
- {{lesson}}
{{/communication_lessons}}

## Prevention Measures

### Infrastructure Improvements
{{#infrastructure_improvements}}
- {{improvement}}
{{/infrastructure_improvements}}

### Process Improvements
{{#process_improvements}}
- {{improvement}}
{{/process_improvements}}

### Monitoring Improvements
{{#monitoring_improvements}}
- {{improvement}}
{{/monitoring_improvements}}

## Stakeholder Communication Summary

### Internal Communications
- **Total Updates Sent:** {{internal_update_count}}
- **Channels Used:** {{internal_channels}}
- **Average Response Time:** {{internal_response_time}}

### External Communications
- **Customer Notifications:** {{customer_notification_count}}
- **Media Mentions:** {{media_mentions}}
- **Regulatory Reports:** {{regulatory_reports_count}}

## Appendices

### Appendix A: Detailed Technical Analysis
[Link to technical analysis document]

### Appendix B: Communication Logs
[Link to communication logs]

### Appendix C: Financial Impact Report
[Link to financial analysis]

### Appendix D: Customer Feedback
[Link to customer feedback summary]

---

**Prepared by:** {{prepared_by}}  
**Reviewed by:** {{reviewed_by}}  
**Approved by:** {{approved_by}}  
**Distribution:** {{distribution_list}}

**Next Review Date:** {{next_review_date}}
```

## Executive Briefings

### C-Level Briefing Template

```markdown
# Executive Briefing: DR Incident Response

**Date:** {{briefing_date}}  
**Time:** {{briefing_time}}  
**Duration:** {{briefing_duration}}  
**Presenter:** {{presenter_name}}  
**Attendees:** {{attendee_list}}

## Situation Overview

### The Bottom Line
{{bottom_line_summary}}

### Key Metrics
- **Incident Classification:** {{incident_classification}}
- **Business Impact:** {{business_impact_summary}}
- **Financial Impact:** ${{financial_impact_estimate}}
- **Customer Impact:** {{customer_impact_summary}}
- **Recovery Status:** {{recovery_status}}

## Current Status

### What's Working
{{#working_systems}}
- {{system_name}}: {{operational_status}}
{{/working_systems}}

### What's Not Working
{{#affected_systems}}
- {{system_name}}: {{impact_description}}
{{/affected_systems}}

### Recovery Progress
- **Recovery Time Objective (RTO):** {{rto_target}}
- **Current Progress:** {{progress_percentage}}%
- **Estimated Completion:** {{completion_eta}}

## Response Actions

### Resource Deployment
- **Personnel:** {{total_personnel}} team members
- **External Support:** {{external_support}}
- **Estimated Cost:** ${{response_cost}}

### Key Decisions Made
{{#key_decisions}}
1. **{{decision_title}}**
   - Rationale: {{decision_rationale}}
   - Impact: {{decision_impact}}
   - Decision Maker: {{decision_maker}}
{{/key_decisions}}

## Risks and Mitigation

### Current Risks
{{#current_risks}}
- **{{risk_name}}** ({{probability}}% probability, {{impact}} impact)
  - Mitigation: {{mitigation}}
{{/current_risks}}

### Regulatory Considerations
{{#regulatory_requirements}}
- **{{regulation}}**: {{requirement_description}}
  - Deadline: {{deadline}}
  - Status: {{compliance_status}}
{{/regulatory_requirements}}

## Communications

### Stakeholder Notifications
| Stakeholder Group | Notifications Sent | Response Rate |
|-------------------|-------------------|---------------|
{{#communication_stats}}
| {{group_name}} | {{notification_count}} | {{response_rate}}% |
{{/communication_stats}}

### Media Relations
- **Media Mentions:** {{media_mentions}}
- **Social Media:** {{social_media_mentions}}
- **Press Releases:** {{press_releases}}

## Looking Forward

### Next 24 Hours
{{#next_24h_priorities}}
1. {{priority}} (Owner: {{owner}})
{{/next_24h_priorities}}

### Longer-term Actions
{{#long_term_actions}}
1. {{action}} (Owner: {{owner}}, Due: {{due_date}})
{{/long_term_actions}}

### Continuous Improvement
{{#improvement_opportunities}}
- {{opportunity}}
{{/improvement_opportunities}}

## Questions and Decisions Needed

### Immediate Decisions
{{#decisions_needed}}
1. **{{decision}}**
   - Options: {{options}}
   - Deadline: {{deadline}}
   - Recommender: {{recommender}}
{{/decisions_needed}}

### Information Requests
{{#information_requests}}
- {{request}} (From: {{requester}})
{{/information_requests}}

## Attachments
- Technical Status Report
- Financial Impact Analysis
- Customer Impact Assessment
- Communications Log

---

**Next Briefing:** {{next_briefing_date}}  
**Contact:** {{presenter_contact}}
```

## Customer Communications

### Customer FAQ Template

```html
<!DOCTYPE html>
<html>
<head>
    <title>Service Issue FAQ - {{issue_date}}</title>
    <style>
        .faq-container { max-width: 800px; margin: 0 auto; padding: 20px; }
        .faq-item { margin-bottom: 30px; padding: 20px; background-color: #f8f9fa; border-radius: 8px; }
        .question { font-weight: bold; color: #007bff; margin-bottom: 10px; font-size: 1.1em; }
        .answer { color: #333; line-height: 1.6; }
        .important { background-color: #fff3cd; padding: 15px; border-left: 4px solid #ffc107; margin: 20px 0; }
        .contact-info { background-color: #d4edda; padding: 15px; border-radius: 5px; margin: 20px 0; }
    </style>
</head>
<body>
    <div class="faq-container">
        <h1>Service Issue FAQ</h1>
        <p><strong>Issue Date:</strong> {{issue_date}}</p>
        <p><strong>Last Updated:</strong> {{last_updated}}</p>
        
        <div class="important">
            <strong>Important:</strong> This issue has been resolved. If you're still experiencing problems, please contact support.
        </div>
        
        <div class="faq-item">
            <div class="question">What happened?</div>
            <div class="answer">
                {{incident_summary}}
            </div>
        </div>
        
        <div class="faq-item">
            <div class="question">When did the issue start?</div>
            <div class="answer">
                The issue started on {{issue_start_time}} and was resolved at {{resolution_time}}.
                The total duration was {{total_duration}}.
            </div>
        </div>
        
        <div class="faq-item">
            <div class="question">What services were affected?</div>
            <div class="answer">
                The following services were impacted:
                <ul>
                    {{#affected_services}}
                    <li>{{service_name}} - {{impact_description}}</li>
                    {{/affected_services}}
                </ul>
            </div>
        </div>
        
        <div class="faq-item">
            <div class="question">Was my data affected?</div>
            <div class="answer">
                {{data_impact_statement}}
            </div>
        </div>
        
        <div class="faq-item">
            <div class="question">Do I need to take any action?</div>
            <div class="answer">
                {{customer_action_required}}
            </div>
        </div>
        
        <div class="faq-item">
            <div class="question">Will I be charged for this downtime?</div>
            <div class="answer">
                {{billing_impact_statement}}
            </div>
        </div>
        
        <div class="faq-item">
            <div class="question">How can I prevent this in the future?</div>
            <div class="answer">
                We're continuously working to improve our infrastructure reliability. 
                This includes:
                <ul>
                    {{#improvement_measures}}
                    <li>{{measure}}</li>
                    {{/improvement_measures}}
                </ul>
            </div>
        </div>
        
        <div class="contact-info">
            <h3>Need More Help?</h3>
            <p>If you have additional questions or concerns:</p>
            <ul>
                <li><strong>Phone:</strong> 1-800-SUPPORT</li>
                <li><strong>Email:</strong> support@company.com</li>
                <li><strong>Chat:</strong> Available on our website</li>
                <li><strong>Support Portal:</strong> https://support.company.com</li>
            </ul>
        </div>
    </div>
</body>
</html>
```

### Customer Compensation Template

```markdown
# Service Credit Notice

**Date:** {{notice_date}}  
**Account:** {{customer_account}}  
**Service Issue:** {{issue_reference}}

## Service Credit Summary

We sincerely apologize for the service disruption you experienced. As a result of our recent service issue, you are eligible for a service credit.

### Incident Details
- **Incident ID:** {{incident_id}}
- **Start Time:** {{incident_start}}
- **Duration:** {{incident_duration}}
- **Services Affected:** {{affected_services}}
- **Credit Amount:** {{credit_amount}}

### Credit Applied
The service credit has been automatically applied to your account and will appear on your next invoice.

### How We Prevent This
We're committed to preventing similar issues in the future. Our improvement plan includes:

{{#improvement_plan}}
- {{improvement_item}}
{{/improvement_plan}}

### Your Account Manager
If you have any questions about this service credit or need to discuss your account, please contact:

**Account Manager:** {{account_manager_name}}  
**Email:** {{account_manager_email}}  
**Phone:** {{account_manager_phone}}

We value your business and appreciate your patience during this incident.

---

**Sincerely,**  
{{company_name}} Customer Success Team
```

## Media Relations

### Press Release Template

```markdown
# FOR IMMEDIATE RELEASE

**{{company_name}} Provides Update on Recent Service Disruption**

{{city}}, {{state}} – {{date}} – {{company_name}}, a leading provider of {{service_description}}, today provided an update regarding a service disruption that occurred on {{incident_date}}.

## Service Restoration Completed

{{company_name}} has successfully restored full service to all customers following a technical issue that impacted {{service_scope}} on {{incident_date}}. The issue was identified and resolved within {{resolution_timeframe}}.

## Incident Details

The service disruption began at {{incident_start_time}} when {{brief_incident_description}}. Our technical teams immediately activated our disaster recovery protocols and began working to restore service.

**Key Timeline:**
- {{incident_start_time}}: Issue detected and response initiated
- {{initial_response_time}}: Emergency response team activated
- {{partial_recovery_time}}: Partial service restored
- {{full_recovery_time}}: Full service restored

## Customer Impact

Approximately {{customer_impact_estimate}} customers were affected by the service disruption. All affected transactions have been processed and no data was lost as a result of the incident.

"We sincerely apologize to our customers for any inconvenience this incident may have caused," said {{spokesperson_name}}, {{spokesperson_title}} at {{company_name}}. "The trust our customers place in us is paramount, and we are committed to preventing similar issues in the future."

## Prevention Measures

{{company_name}} has implemented the following measures to prevent similar incidents:

{{#prevention_measures}}
- {{measure}}
{{/prevention_measures}}

## About {{company_name}}

{{company_description}}

For more information about {{company_name}}, visit {{website_url}}.

### Media Contact:
{{media_contact_name}}  
{{media_contact_title}}  
{{media_contact_phone}}  
{{media_contact_email}}

### Investor Relations:
{{ir_contact_name}}  
{{media_contact_phone}}  
{{ir_contact_email}}

---

*This press release contains forward-looking statements that involve risks and uncertainties. Actual results may differ materially from those projected. For more information about risks and uncertainties, please refer to our filings with the Securities and Exchange Commission.*
```

## Communication Channels

### Channel Configuration

```yaml
communication_channels:
  slack:
    webhook_url: "${SLACK_WEBHOOK_URL}"
    channels:
      dr-incidents: "#dr-incidents"
      executive-briefings: "#exec-briefings"
      customer-updates: "#customer-comm"
    
  email:
    smtp_server: "smtp.company.com"
    smtp_port: 587
    from_address: "dr-alerts@company.com"
    distribution_lists:
      executives: "c-suite@company.com"
      technical_teams: "tech-teams@company.com"
      customers: "customer-updates@company.com"
      regulators: "compliance@company.com"
    
  sms:
    provider: "twilio"
    account_sid: "${TWILIO_ACCOUNT_SID}"
    auth_token: "${TWILIO_AUTH_TOKEN}"
    from_number: "+1555DRALERT"
    
  website:
    status_page_url: "https://status.company.com"
    api_endpoint: "https://api.status.company.com/v1"
    
  social_media:
    twitter_handle: "@company"
    linkedin_company: "company-name"
    
  voice:
    provider: "twilio"
    conference_bridge: "+1555-DR-MEET"
```

### Message Templates Library

```json
{
  "templates": {
    "incident_initial": {
      "subject": "CRITICAL: {{service_name}} Service Disruption - {{incident_id}}",
      "priority": "high",
      "variables": ["service_name", "incident_id", "start_time", "impact"]
    },
    "status_update": {
      "subject": "Update: {{service_name}} Incident {{incident_id}} - {{update_type}}",
      "priority": "medium",
      "variables": ["service_name", "incident_id", "update_type", "progress"]
    },
    "resolution": {
      "subject": "RESOLVED: {{service_name}} Service Issue {{incident_id}}",
      "priority": "low",
      "variables": ["service_name", "incident_id", "resolution_time", "root_cause"]
    },
    "executive_brief": {
      "subject": "Executive Brief: DR Incident {{incident_id}}",
      "priority": "high",
      "variables": ["incident_id", "severity", "business_impact", "recovery_status"]
    }
  },
  "variables": {
    "service_name": {
      "description": "Name of the affected service",
      "examples": ["Payment Processing", "Customer Portal", "API Gateway"]
    },
    "incident_id": {
      "description": "Unique incident identifier",
      "pattern": "INC-YYYYMMDD-XXXX",
      "example": "INC-20251030-001"
    }
  }
}
```

---

**Communication Team Contacts:**
- Communications Director: +1-555-0401
- Crisis Communications Manager: +1-555-0402
- Customer Communications: +1-555-0403
- Media Relations: +1-555-0404

**Document Control:**
- Version: 1.0
- Last Review: 2025-10-30
- Next Review: 2026-01-30
- Owner: Communications Team