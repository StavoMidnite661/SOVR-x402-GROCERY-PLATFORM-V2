# Change Approval Process

## Purpose
This document outlines the change approval process for the SOVR platform, ensuring all changes are properly evaluated, authorized, and documented before implementation. This process minimizes risk while maintaining operational efficiency.

## Scope
- All production changes
- Infrastructure modifications
- Database changes
- Security updates
- Configuration changes
- Emergency changes

## Change Classification

### Risk Levels

#### Low Risk Changes
**Characteristics:**
- Standard maintenance tasks
- Routine updates with no system impact
- Configuration changes with rollback capability
- Documentation updates
- Non-critical dependency updates

**Approval Required:**
- Change Initiator approval
- Team Lead review

**Examples:**
- Update documentation
- Modify monitoring thresholds
- Routine log rotation
- Add non-critical metrics

#### Medium Risk Changes
**Characteristics:**
- Changes affecting system performance
- New feature deployments
- Third-party integrations
- Configuration changes with potential side effects
- Database schema modifications

**Approval Required:**
- Change Advisory Board (CAB) approval
- Technical Lead review
- Security review (if applicable)

**Examples:**
- Deploy new features
- Add new API endpoints
- Modify database schemas
- Integrate new third-party services

#### High Risk Changes
**Characteristics:**
- Changes to core infrastructure
- Security-related modifications
- Changes affecting data integrity
- Complex multi-system changes
- Changes with limited rollback capability

**Approval Required:**
- Emergency CAB approval
- Executive approval
- Security team approval
- Business stakeholder approval

**Examples:**
- Infrastructure architecture changes
- Security patches requiring system restart
- Database migrations
- Payment system changes

### Change Types

#### Standard Changes
- Pre-approved, routine changes
- Well-documented procedures
- Low risk of service disruption
- Can be scheduled in regular change windows

#### Normal Changes
- Changes requiring CAB approval
- May require testing and validation
- Scheduled in advance
- Medium to high risk

#### Emergency Changes
- Unplanned changes required to restore service
- Minimal approval required
- Can be implemented immediately
- Post-implementation review required

## Change Advisory Board (CAB)

### CAB Composition
- **Chair**: Chief Technology Officer (CTO)
- **Technical Members**:
  - Engineering Manager
  - DevOps Lead
  - Database Administrator
  - Security Engineer
- **Business Members**:
  - Product Manager
  - Operations Manager

### CAB Responsibilities
- Review change requests
- Approve or reject changes
- Schedule change windows
- Monitor change implementation
- Conduct post-implementation reviews

### CAB Meeting Schedule
- **Regular CAB**: Weekly (Monday 10:00 AM)
- **Emergency CAB**: As needed (24/7 availability)

## Change Request Process

### Step 1: Change Request Creation
```bash
# Create change request
create_change_request() {
    local change_id="$1"
    local title="$2"
    local description="$3"
    local risk_level="$4"
    local implementation_date="$5"
    
    cat > "change_requests/${change_id}.yaml" << EOF
change_id: $change_id
title: $title
description: |
  $description
risk_level: $risk_level
implementation_date: $implementation_date
requested_by: $(whoami)
request_date: $(date +%Y-%m-%d)
status: draft
EOF
    
    echo "Change request created: $change_id"
}

# Example usage
create_change_request "CR-2025-001" \
    "Update Node.js version to 18.x" \
    "Update production servers to Node.js 18.17.0 for improved performance and security" \
    "medium" \
    "2025-11-01"
```

### Step 2: Technical Impact Assessment
```yaml
# Technical impact assessment template
impact_assessment:
  system_components:
    - Frontend Application
    - API Services
    - Database
    - Monitoring Systems
  
  affected_services:
    - web-api
    - admin-api
    - websocket-service
    - background-worker
  
  dependencies:
    - npm packages
    - system libraries
    - infrastructure components
  
  resource_requirements:
    - disk_space: "2GB"
    - memory: "512MB"
    - network_bandwidth: "100Mbps"
    - cpu_cores: 2
  
  rollback_strategy:
    - automated_rollback: true
    - rollback_duration: "15 minutes"
    - rollback_steps:
      - 1. Revert to previous version
      - 2. Update configuration
      - 3. Restart services
      - 4. Verify functionality
```

### Step 3: Risk Assessment Matrix
```bash
# Risk assessment script
perform_risk_assessment() {
    local change_id="$1"
    
    echo "=== Risk Assessment for $change_id ==="
    
    # Calculate risk score
    technical_complexity=$(echo "scale=1; $TECHNICAL_COMPLEXITY * 1.0" | bc)
    system_impact=$(echo "scale=1; $SYSTEM_IMPACT * 1.5" | bc)
    rollback_difficulty=$(echo "scale=1; $ROLLBACK_DIFFICULTY * 1.2" | bc)
    frequency_of_change=$(echo "scale=1; $FREQUENCY_OF_CHANGE * 0.8" | bc)
    
    total_risk=$(echo "scale=1; $technical_complexity + $system_impact + $rollback_difficulty + $frequency_of_change" | bc)
    
    # Determine risk level
    if (( $(echo "$total_risk <= 3.0" | bc -l) )); then
        risk_level="low"
    elif (( $(echo "$total_risk <= 6.0" | bc -l) )); then
        risk_level="medium"
    else
        risk_level="high"
    fi
    
    echo "Technical Complexity: $TECHNICAL_COMPLEXITY/5"
    echo "System Impact: $SYSTEM_IMPACT/5"
    echo "Rollback Difficulty: $ROLLBACK_DIFFICULTY/5"
    echo "Frequency of Change: $FREQUENCY_OF_CHANGE/5"
    echo "Total Risk Score: $total_risk"
    echo "Risk Level: $risk_level"
    
    # Save assessment
    echo "risk_level: $risk_level" >> "change_requests/${change_id}.yaml"
    echo "risk_score: $total_risk" >> "change_requests/${change_id}.yaml"
    
    return 0
}

# Example risk assessment inputs
TECHNICAL_COMPLEXITY=3
SYSTEM_IMPACT=4
ROLLBACK_DIFFICULTY=2
FREQUENCY_OF_CHANGE=1
perform_risk_assessment "CR-2025-001"
```

### Step 4: Business Impact Assessment
```bash
# Business impact assessment
perform_business_impact_assessment() {
    local change_id="$1"
    
    echo "=== Business Impact Assessment ==="
    
    # Service availability impact
    read -p "Estimated downtime (minutes): " downtime
    read -p "Affected user percentage (%): " user_impact
    read -p "Revenue impact ($): " revenue_impact
    read -p "Customer support impact (1-10): " support_impact
    
    # Critical business periods
    echo "Critical periods to avoid:"
    echo "1. Black Friday (November 24-27, 2025)"
    echo "2. Cyber Monday (November 27, 2025)"
    echo "3. Year-end closing (December 20-31, 2025)"
    echo "4. Tax season (January 1 - April 15, 2026)"
    
    # Regulatory requirements
    echo "Compliance requirements:"
    echo "- PCI DSS compliance must be maintained"
    echo "- GDPR data protection requirements"
    echo "- SOC 2 Type II audit compliance"
    
    # Customer communication plan
    echo "Customer communication required: $([ $user_impact -gt 10 ] && echo 'Yes' || echo 'No')"
    
    cat >> "change_requests/${change_id}.yaml" << EOF
business_impact:
  downtime_minutes: $downtime
  user_impact_percentage: $user_impact
  revenue_impact: $revenue_impact
  support_impact: $support_impact
  customer_communication_required: $([ $user_impact -gt 10 ] && echo 'true' || echo 'false')
EOF
}

perform_business_impact_assessment "CR-2025-001"
```

### Step 5: Approval Workflow
```bash
# Approval workflow management
submit_for_approval() {
    local change_id="$1"
    
    echo "=== Submitting Change for Approval ==="
    
    # Assign approvers based on risk level
    risk_level=$(grep "risk_level:" "change_requests/${change_id}.yaml" | cut -d' ' -f2)
    
    case $risk_level in
        "low")
            approvers=("team_lead")
            ;;
        "medium")
            approvers=("technical_lead" "security_engineer" "operations_manager")
            ;;
        "high")
            approvers=("cto" "security_team" "business_stakeholder" "operations_manager")
            ;;
    esac
    
    # Send approval requests
    for approver in "${approvers[@]}"; do
        echo "Sending approval request to $approver..."
        send_approval_request "$change_id" "$approver"
    done
    
    # Update status
    sed -i "s/status: draft/status: pending_approval/" "change_requests/${change_id}.yaml"
    
    echo "Change request submitted for approval"
}

send_approval_request() {
    local change_id="$1"
    local approver="$2"
    
    # Email template
    cat << EOF > "approval_requests/${change_id}_${approver}.html"
<!DOCTYPE html>
<html>
<head>
    <title>Change Request Approval - $change_id</title>
    <style>
        body { font-family: Arial, sans-serif; margin: 20px; }
        .header { background-color: #f0f0f0; padding: 10px; }
        .content { margin: 20px 0; }
        .approval-buttons { margin: 20px 0; }
        .approve { background-color: #4CAF50; color: white; padding: 10px 20px; margin-right: 10px; }
        .reject { background-color: #f44336; color: white; padding: 10px 20px; }
    </style>
</head>
<body>
    <div class="header">
        <h2>Change Request Approval Required</h2>
        <p>Change ID: $change_id</p>
    </div>
    <div class="content">
        <p>You have been requested to approve the following change:</p>
        <pre>$(cat "change_requests/${change_id}.yaml")</pre>
    </div>
    <div class="approval-buttons">
        <form action="https://cab.sovr.ai/approve" method="post" style="display: inline;">
            <input type="hidden" name="change_id" value="$change_id">
            <input type="hidden" name="approver" value="$approver">
            <input type="hidden" name="decision" value="approved">
            <button type="submit" class="approve">Approve</button>
        </form>
        <form action="https://cab.sovr.ai/approve" method="post" style="display: inline;">
            <input type="hidden" name="change_id" value="$change_id">
            <input type="hidden" name="approver" value="$approver">
            <input type="hidden" name="decision" value="rejected">
            <button type="submit" class="reject">Reject</button>
        </form>
    </div>
</body>
</html>
EOF
    
    echo "Approval request sent to $approver"
}

submit_for_approval "CR-2025-001"
```

## Approval Criteria

### Low Risk Approval Criteria
- [ ] Technical review completed
- [ ] Rollback plan documented
- [ ] Testing completed in staging
- [ ] No critical dependencies affected
- [ ] Team Lead approval received

### Medium Risk Approval Criteria
- [ ] Technical impact assessment completed
- [ ] Risk assessment performed
- [ ] Business impact assessed
- [ ] Security review completed (if applicable)
- [ ] Performance testing passed
- [ ] CAB approval received
- [ ] Customer communication plan created (if needed)

### High Risk Approval Criteria
- [ ] All medium risk criteria met
- [ ] Executive approval received
- [ ] Security team approval
- [ ] Business stakeholder approval
- [ ] Compliance review completed
- [ ] Emergency response plan prepared
- [ ] Post-implementation review scheduled

## Emergency Change Process

### Emergency Change Authorization
```bash
# Emergency change authorization
authorize_emergency_change() {
    local change_id="$1"
    local justification="$2"
    local authorization_level="$3"
    
    echo "=== Emergency Change Authorization ==="
    
    # Log authorization
    cat >> "change_requests/${change_id}.yaml" << EOF
emergency_change: true
justification: |
  $justification
authorized_by: $authorization_level
authorization_time: $(date)
status: emergency_approved
EOF
    
    # Notify stakeholders
    send_emergency_notification "$change_id" "$justification"
    
    echo "Emergency change authorized: $change_id"
}

send_emergency_notification() {
    local change_id="$1"
    local justification="$2"
    
    # Slack emergency notification
    curl -X POST -H 'Content-type: application/json' \
        --data "{
            \"text\": \"🚨 Emergency Change Authorized\",
            \"channel\": \"#emergency\",
            \"attachments\": [{
                \"color\": \"danger\",
                \"fields\": [{
                    \"title\": \"Change ID\",
                    \"value\": \"$change_id\",
                    \"short\": true
                }, {
                    \"title\": \"Justification\",
                    \"value\": \"$justification\",
                    \"short\": false
                }, {
                    \"title\": \"Authorized By\",
                    \"value\": \"$(whoami)\",
                    \"short\": true
                }]
            }]
        }" \
        $SLACK_WEBHOOK_URL
    
    # Email notification
    {
        echo "Subject: [URGENT] Emergency Change Authorization - $change_id"
        echo "To: cto@sovr.ai, devops@sovr.ai"
        echo "X-Priority: 1"
        echo ""
        echo "EMERGENCY CHANGE AUTHORIZED"
        echo "Change ID: $change_id"
        echo "Authorized By: $(whoami)"
        echo "Authorization Time: $(date)"
        echo ""
        echo "Justification:"
        echo "$justification"
        echo ""
        echo "This is an automated notification."
    } | sendmail cto@sovr.ai devops@sovr.ai
}

# Example emergency authorization
authorize_emergency_change "EC-2025-047" \
    "Critical security vulnerability requires immediate patching" \
    "CTO"
```

### Emergency Change Requirements
- [ ] Service restoration is critical
- [ ] Normal approval process would cause unacceptable delays
- [ ] Justification is documented
- [ ] Authorization level is appropriate
- [ ] Post-implementation review is scheduled

## Change Implementation Tracking

### Change Status Management
```bash
# Update change status
update_change_status() {
    local change_id="$1"
    local status="$2"
    local notes="$3"
    
    # Update status in change request
    sed -i "s/status: .*/status: $status/" "change_requests/${change_id}.yaml"
    
    # Add timestamp
    sed -i "/status: $status/a updated_at: $(date)" "change_requests/${change_id}.yaml"
    
    # Add notes
    if [ -n "$notes" ]; then
        echo "notes: |" >> "change_requests/${change_id}.yaml"
        echo "  $notes" >> "change_requests/${change_id}.yaml"
    fi
    
    # Log status change
    echo "$(date): Change $change_id status updated to $status" >> "logs/change_management.log"
    
    # Send notification
    send_status_notification "$change_id" "$status"
}

send_status_notification() {
    local change_id="$1"
    local status="$2"
    
    # Determine notification channel based on status
    case $status in
        "approved")
            channel="#deployments"
            emoji="✅"
            ;;
        "rejected")
            channel="#general"
            emoji="❌"
            ;;
        "in_progress")
            channel="#deployments"
            emoji="🔄"
            ;;
        "completed")
            channel="#deployments"
            emoji="🎉"
            ;;
    esac
    
    # Send Slack notification
    curl -X POST -H 'Content-type: application/json' \
        --data "{
            \"channel\": \"$channel\",
            \"text\": \"$emoji Change $change_id: $status\"
        }" \
        $SLACK_WEBHOOK_URL
}
```

### Change Metrics and Reporting
```bash
# Generate change metrics
generate_change_metrics() {
    local period="${1:-monthly}"
    
    echo "=== Change Management Metrics - $period ==="
    
    # Count changes by status
    total_changes=$(find change_requests/ -name "*.yaml" | wc -l)
    approved_changes=$(grep -l "status: approved" change_requests/*.yaml | wc -l)
    rejected_changes=$(grep -l "status: rejected" change_requests/*.yaml | wc -l)
    in_progress_changes=$(grep -l "status: in_progress" change_requests/*.yaml | wc -l)
    completed_changes=$(grep -l "status: completed" change_requests/*.yaml | wc -l)
    
    # Calculate approval rate
    if [ $total_changes -gt 0 ]; then
        approval_rate=$(echo "scale=2; $approved_changes * 100 / $total_changes" | bc)
    else
        approval_rate=0
    fi
    
    # Count changes by risk level
    low_risk=$(grep -l "risk_level: low" change_requests/*.yaml | wc -l)
    medium_risk=$(grep -l "risk_level: medium" change_requests/*.yaml | wc -l)
    high_risk=$(grep -l "risk_level: high" change_requests/*.yaml | wc -l)
    
    # Emergency changes
    emergency_changes=$(grep -l "emergency_change: true" change_requests/*.yaml | wc -l)
    
    # Average approval time
    avg_approval_time=$(calculate_average_approval_time)
    
    echo "Total Changes: $total_changes"
    echo "Approved: $approved_changes ($approval_rate%)"
    echo "Rejected: $rejected_changes"
    echo "In Progress: $in_progress_changes"
    echo "Completed: $completed_changes"
    echo ""
    echo "Risk Distribution:"
    echo "  Low Risk: $low_risk"
    echo "  Medium Risk: $medium_risk"
    echo "  High Risk: $high_risk"
    echo ""
    echo "Emergency Changes: $emergency_changes"
    echo "Average Approval Time: $avg_approval_time hours"
}

calculate_average_approval_time() {
    # This would parse timestamps from change requests
    # For demo purposes, returning a static value
    echo "24.5"
}

generate_change_metrics "monthly"
```

## Documentation and Audit Trail

### Change Record Template
```yaml
# Complete change record template
change_record:
  change_id: "CR-2025-001"
  title: "Update Node.js version to 18.x"
  description: |
    Update production servers to Node.js 18.17.0 for improved performance
    and security. This change includes updating the runtime, updating all
    dependencies, and testing compatibility.
  
  # Classification
  change_type: "standard"
  risk_level: "medium"
  priority: "normal"
  
  # Request details
  requested_by: "john.doe@sovr.ai"
  request_date: "2025-10-25"
  target_date: "2025-11-01"
  
  # Approval workflow
  approvals:
    - name: "Team Lead"
      status: "approved"
      date: "2025-10-26"
      comments: "Approved after technical review"
    - name: "Security Engineer"
      status: "approved"
      date: "2025-10-26"
      comments: "No security concerns identified"
    - name: "CAB"
      status: "approved"
      date: "2025-10-28"
      comments: "Approved for November 1 deployment window"
  
  # Implementation
  implementation:
    start_time: "2025-11-01T02:00:00Z"
    end_time: "2025-11-01T03:30:00Z"
    duration_minutes: 90
    implemented_by: "devops-bot"
    
  # Validation
  validation:
    health_checks: "passed"
    performance_tests: "passed"
    security_scan: "passed"
    smoke_tests: "passed"
    
  # Rollback plan
  rollback:
    automated: true
    tested: true
    triggered: false
    reason: null
    
  # Post-implementation
  post_implementation:
    review_date: "2025-11-02"
    issues: []
    lessons_learned: []
    success_criteria_met: true
```

## Compliance and Governance

### Regulatory Requirements
- **PCI DSS**: All changes to payment processing systems require security review
- **GDPR**: Changes affecting personal data require data protection review
- **SOC 2**: All changes must be logged and tracked for audit purposes
- **SOX**: Financial system changes require additional approval layers

### Audit Trail Requirements
- All change requests must be logged
- Approval decisions must be documented
- Implementation steps must be recorded
- Rollback actions must be tracked
- Post-implementation reviews must be completed

## Contact Information
- **CAB Chair**: cto@sovr.ai
- **CAB Secretary**: cab-secretary@sovr.ai
- **Change Manager**: change.manager@sovr.ai
- **Emergency Authorization**: emergency-authorization@sovr.ai

## Revision History
| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-10-30 | SOVR DevOps | Initial version |

---
*This document is part of the SOVR Operations Manual. For questions or updates, contact the Change Management team.*