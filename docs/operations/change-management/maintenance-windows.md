# Maintenance Windows and Schedules

## Purpose
This document establishes maintenance windows and scheduling procedures for the SOVR platform, ensuring minimal service disruption while maintaining system reliability and availability. These procedures coordinate planned maintenance activities with business operations.

## Scope
- Scheduled maintenance windows
- Emergency maintenance procedures
- Business calendar considerations
- Stakeholder notification requirements
- Change scheduling coordination

## Maintenance Window Types

### Standard Maintenance Windows
- **Weekend Windows**: Saturday 2:00 AM - 6:00 AM EST
- **Weekday Night Windows**: Wednesday 11:00 PM - 3:00 AM EST
- **Monthly Windows**: First Sunday of each month, 1:00 AM - 7:00 AM EST

### Extended Maintenance Windows
- **Major Releases**: First weekend of each month, Saturday 12:00 AM - Monday 6:00 AM EST
- **Infrastructure Upgrades**: Scheduled quarterly, Saturday 8:00 PM - Sunday 8:00 AM EST
- **Security Patches**: As needed, maximum 4-hour duration during approved windows

### Emergency Maintenance Windows
- **Critical Security**: 24/7 availability, immediate notification required
- **Service Restoration**: 24/7 availability, 2-hour maximum duration
- **Compliance Issues**: Within 24 hours of identification

## Business Calendar Considerations

### High-Traffic Periods to Avoid
```bash
# Generate business calendar blackout periods
generate_blackout_periods() {
    local year="${1:-2025}"
    
    echo "=== Business Calendar Blackout Periods $year ==="
    
    # E-commerce events
    blackout_periods=(
        # Black Friday (4 days)
        "2025-11-27:2025-11-30:Black Friday Shopping Period"
        # Cyber Monday
        "2025-11-27:2025-11-28:Cyber Monday"
        # Holiday Shopping (December 1-24)
        "2025-12-01:2025-12-24:Holiday Shopping Season"
        # New Year
        "2025-12-31:2026-01-02:New Year Holiday"
        # Tax Season
        "2026-01-01:2026-04-15:Tax Season (High Volume)"
        # Quarterly Earnings
        "2025-10-28:2025-10-29:Q3 Earnings"
        "2026-01-28:2026-01-29:Q4 Earnings"
        "2026-04-28:2026-04-29:Q1 Earnings"
        "2026-07-28:2026-07-29:Q2 Earnings"
    )
    
    echo "Designated Blackout Periods:"
    for period in "${blackout_periods[@]}"; do
        start_date=$(echo "$period" | cut -d':' -f1)
        end_date=$(echo "$period" | cut -d':' -f2)
        description=$(echo "$period" | cut -d':' -f3-)
        
        echo "  $start_date - $end_date: $description"
    done
    
    # Create calendar file
    cat > "calendar/blackout_periods_${year}.ics" << EOF
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//SOVR//Maintenance Windows//EN
EOF
    
    for period in "${blackout_periods[@]}"; do
        start_date=$(echo "$period" | cut -d':' -f1)
        end_date=$(echo "$period" | cut -d':' -f2)
        description=$(echo "$period" | cut -d':' -f3-)
        
        cat >> "calendar/blackout_periods_${year}.ics" << EOF
BEGIN:VEVENT
UID:$(echo "$description" | tr ' ' '_' | tr '[:upper:]' '[:lower:]')@sovr.ai
DTSTAMP:$(date -u +%Y%m%dT%H%M%SZ)
DTSTART:$start_date
DTEND:$end_date
SUMMARY:Maintenance Blackout - $description
DESCRIPTION:No maintenance activities permitted during this period
CATEGORIES:MAINTENANCE,BLACKOUT
END:VEVENT
EOF
    done
    
    echo "END:VCALENDAR" >> "calendar/blackout_periods_${year}.ics"
    
    echo "Blackout calendar created: calendar/blackout_periods_${year}.ics"
}

generate_blackout_periods "2025"
```

### Critical Business Hours
```bash
# Define critical business hours
define_critical_hours() {
    echo "=== Critical Business Hours ==="
    
    # Global timezone business hours
    declare -A business_hours=(
        ["US-EST"]="09:00-17:00"
        ["US-PST"]="09:00-17:00"
        ["US-CST"]="09:00-17:00"
        ["UK"]="08:00-18:00"
        ["EU-CET"]="08:00-18:00"
        ["APAC-SGT"]="08:00-18:00"
        ["APAC-JST"]="08:00-17:00"
    )
    
    echo "Critical Business Hours by Timezone:"
    for tz in "${!business_hours[@]}"; do
        echo "  $tz: ${business_hours[$tz]}"
    done
    
    # Weekend operations
    weekend_hours=("US" "UK" "EU")
    for region in "${weekend_hours[@]}"; do
        echo "  $region Weekend: Limited (Support only)"
    done
    
    # Create automated scheduling rules
    cat > "scheduling/critical_hours_config.json" << EOF
{
    "critical_hours": {
        "US-EST": {
            "weekdays": "09:00-17:00",
            "weekends": "00:00-24:00"
        },
        "US-PST": {
            "weekdays": "09:00-17:00",
            "weekends": "00:00-24:00"
        },
        "UK": {
            "weekdays": "08:00-18:00",
            "weekends": "10:00-16:00"
        },
        "EU-CET": {
            "weekdays": "08:00-18:00",
            "weekends": "10:00-16:00"
        },
        "APAC-SGT": {
            "weekdays": "08:00-18:00",
            "weekends": "Closed"
        }
    },
    "blackout_periods": [
        "2025-11-27:2025-11-30",
        "2025-12-01:2025-12-24",
        "2025-12-31:2026-01-02"
    ]
}
EOF
    
    echo "Critical hours configuration saved"
}

define_critical_hours
```

## Maintenance Window Scheduling

### Automated Scheduling System
```python
#!/usr/bin/env python3
# maintenance_scheduler.py

import json
import datetime
from typing import List, Dict, Optional

class MaintenanceScheduler:
    def __init__(self, config_file: str):
        with open(config_file, 'r') as f:
            self.config = json.load(f)
    
    def is_maintenance_window_available(self, start_time: datetime.datetime, 
                                       duration_hours: int,
                                       change_type: str = "normal") -> bool:
        """Check if maintenance window is available"""
        
        end_time = start_time + datetime.timedelta(hours=duration_hours)
        
        # Check blackout periods
        if self._is_in_blackout_period(start_time, end_time):
            return False
        
        # Check critical business hours
        if not self._is_outside_critical_hours(start_time, end_time):
            return False
        
        # Check existing scheduled maintenance
        if self._has_conflicting_maintenance(start_time, end_time):
            return False
        
        # Check resource availability
        if not self._check_resource_availability(duration_hours):
            return False
        
        return True
    
    def find_next_available_window(self, duration_hours: int, 
                                 change_type: str = "normal") -> Optional[datetime.datetime]:
        """Find next available maintenance window"""
        
        # Define search window (next 30 days)
        search_end = datetime.datetime.now() + datetime.timedelta(days=30)
        current = datetime.datetime.now()
        
        # Preferred windows based on change type
        preferred_windows = self._get_preferred_windows(change_type)
        
        while current < search_end:
            for window_start, window_end in preferred_windows:
                # Check if current time falls within preferred window
                if self._time_matches_window(current, window_start, window_end):
                    if self.is_maintenance_window_available(current, duration_hours, change_type):
                        return current
            
            # Move to next day
            current += datetime.timedelta(days=1)
        
        return None
    
    def schedule_maintenance(self, change_id: str, start_time: datetime.datetime,
                           duration_hours: int, change_type: str = "normal") -> Dict:
        """Schedule maintenance window"""
        
        if not self.is_maintenance_window_available(start_time, duration_hours, change_type):
            raise ValueError("Maintenance window not available")
        
        # Create maintenance record
        maintenance = {
            "change_id": change_id,
            "start_time": start_time.isoformat(),
            "end_time": (start_time + datetime.timedelta(hours=duration_hours)).isoformat(),
            "duration_hours": duration_hours,
            "change_type": change_type,
            "status": "scheduled",
            "created_at": datetime.datetime.now().isoformat()
        }
        
        # Save to maintenance calendar
        self._save_maintenance(maintenance)
        
        # Send notifications
        self._send_scheduling_notifications(maintenance)
        
        return maintenance
    
    def _is_in_blackout_period(self, start_time: datetime.datetime, 
                              end_time: datetime.datetime) -> bool:
        """Check if time falls in blackout period"""
        for blackout in self.config.get("blackout_periods", []):
            blackout_start, blackout_end = blackout.split(":")
            blackout_start = datetime.datetime.fromisoformat(blackout_start)
            blackout_end = datetime.datetime.fromisoformat(blackout_end)
            
            if start_time <= blackout_end and end_time >= blackout_start:
                return True
        return False
    
    def _is_outside_critical_hours(self, start_time: datetime.datetime, 
                                 end_time: datetime.datetime) -> bool:
        """Check if maintenance is outside critical business hours"""
        # Simplified check - in production, this would check against
        # all timezone critical hours
        weekday = start_time.weekday()
        hour = start_time.hour
        
        # Allow maintenance during off-peak hours
        if weekday < 5:  # Weekday
            return hour >= 22 or hour < 6
        else:  # Weekend
            return True
    
    def _get_preferred_windows(self, change_type: str) -> List:
        """Get preferred maintenance windows for change type"""
        windows = {
            "normal": [
                ("02:00", "06:00"),  # Saturday night
                ("23:00", "03:00"),  # Wednesday night
            ],
            "emergency": [
                ("00:00", "23:59"),  # 24/7
            ],
            "major": [
                ("00:00", "06:00"),  # First weekend of month
            ]
        }
        return windows.get(change_type, windows["normal"])

if __name__ == "__main__":
    scheduler = MaintenanceScheduler("scheduling/critical_hours_config.json")
    
    # Example usage
    start_time = datetime.datetime(2025, 11, 2, 2, 0)  # Sunday 2 AM
    duration = 2
    
    if scheduler.is_maintenance_window_available(start_time, duration):
        maintenance = scheduler.schedule_maintenance("CR-2025-001", start_time, duration)
        print(f"Maintenance scheduled: {maintenance}")
    else:
        next_window = scheduler.find_next_available_window(duration)
        print(f"Next available window: {next_window}")
```

### Manual Scheduling Interface
```bash
# Manual maintenance scheduling
schedule_maintenance_window() {
    local change_id="$1"
    local start_time="$2"
    local duration="$3"
    local description="$4"
    
    echo "=== Scheduling Maintenance Window ==="
    echo "Change ID: $change_id"
    echo "Start Time: $start_time"
    echo "Duration: ${duration} hours"
    echo "Description: $description"
    
    # Validate schedule
    validate_maintenance_schedule "$change_id" "$start_time" "$duration" || {
        echo "ERROR: Schedule validation failed"
        return 1
    }
    
    # Create maintenance record
    maintenance_record=$(cat << EOF
{
    "change_id": "$change_id",
    "start_time": "$start_time",
    "duration_hours": $duration,
    "description": "$description",
    "status": "scheduled",
    "created_by": "$(whoami)",
    "created_at": "$(date -Iseconds)"
}
EOF
)
    
    # Save to calendar
    echo "$maintenance_record" > "calendar/maintenance/${change_id}.json"
    
    # Create calendar event
    create_maintenance_calendar_event "$change_id" "$start_time" "$duration" "$description"
    
    # Send notifications
    send_maintenance_notifications "$change_id" "scheduled" "$start_time" "$description"
    
    # Update scheduling system
    update_scheduling_system "$change_id" "scheduled" "$start_time"
    
    echo "Maintenance window scheduled successfully"
}

validate_maintenance_schedule() {
    local change_id="$1"
    local start_time="$2"
    local duration="$3"
    
    echo "Validating maintenance schedule..."
    
    # Check if change ID exists
    if [ ! -f "change_requests/${change_id}.yaml" ]; then
        echo "ERROR: Change request not found"
        return 1
    fi
    
    # Parse start time
    local start_timestamp=$(date -d "$start_time" +%s 2>/dev/null)
    local current_timestamp=$(date +%s)
    local min_advance=86400  # 24 hours advance notice
    
    # Check advance notice
    if [ $((start_timestamp - current_timestamp)) -lt $min_advance ]; then
        echo "ERROR: Insufficient advance notice (minimum 24 hours required)"
        return 1
    fi
    
    # Check blackout periods
    if is_blackout_period "$start_time" "$duration"; then
        echo "ERROR: Scheduled time falls in blackout period"
        return 1
    fi
    
    # Check conflicts
    if has_scheduling_conflict "$start_time" "$duration"; then
        echo "WARNING: Scheduling conflict detected"
        read -p "Continue anyway? (y/N): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            echo "Schedule cancelled due to conflicts"
            return 1
        fi
    fi
    
    echo "Schedule validation passed"
    return 0
}

is_blackout_period() {
    local start_time="$1"
    local duration="$2"
    
    # Check against business calendar blackout periods
    while IFS= read -r line; do
        if [[ $line =~ blackout ]]; then
            local blackout_start=$(echo "$line" | cut -d' ' -f1)
            local blackout_end=$(echo "$line" | cut -d' ' -f2)
            
            # Simple overlap check (in production, use proper date comparison)
            if [[ "$start_time" == "$blackout_start"* ]]; then
                return 0  # In blackout period
            fi
        fi
    done < "calendar/blackout_periods.txt"
    
    return 1  # Not in blackout period
}

has_scheduling_conflict() {
    local start_time="$1"
    local duration="$2"
    
    # Check for existing maintenance
    for maintenance in "calendar/maintenance"/*.json; do
        if [ -f "$maintenance" ]; then
            local existing_start=$(jq -r '.start_time' "$maintenance")
            local existing_duration=$(jq -r '.duration_hours' "$maintenance")
            
            # Check for time overlap (simplified)
            if [[ "$start_time" == "$existing_start"* ]]; then
                return 0  # Conflict found
            fi
        fi
    done
    
    return 1  # No conflicts
}
```

## Emergency Maintenance Procedures

### Emergency Maintenance Authorization
```bash
# Emergency maintenance procedures
authorize_emergency_maintenance() {
    local change_id="$1"
    local justification="$2"
    local urgency="$3"
    local estimated_duration="$4"
    
    echo "=== Emergency Maintenance Authorization ==="
    echo "Change ID: $change_id"
    echo "Justification: $justification"
    echo "Urgency: $urgency"
    echo "Estimated Duration: $estimated_duration"
    
    # Determine authorization requirements
    case "$urgency" in
        "critical")
            required_approval="cto"
            max_response_time="15"  # minutes
            ;;
        "high")
            required_approval="devops_manager"
            max_response_time="60"  # minutes
            ;;
        "medium")
            required_approval="team_lead"
            max_response_time="120"  # minutes
            ;;
    esac
    
    echo "Required Approval: $required_approval"
    echo "Maximum Response Time: ${max_response_time} minutes"
    
    # Create emergency request
    create_emergency_request "$change_id" "$justification" "$urgency" \
        "$estimated_duration" "$required_approval"
    
    # Request approval
    request_emergency_approval "$change_id" "$required_approval" "$max_response_time"
    
    # Monitor approval response
    monitor_approval_response "$change_id" "$max_response_time" || {
        echo "ERROR: Approval response timeout"
        return 1
    }
    
    # Schedule emergency maintenance
    schedule_emergency_maintenance "$change_id"
    
    return 0
}

create_emergency_request() {
    local change_id="$1"
    local justification="$2"
    local urgency="$3"
    local duration="$4"
    local required_approval="$5"
    
    cat > "maintenance/emergency/${change_id}.json" << EOF
{
    "change_id": "$change_id",
    "type": "emergency",
    "urgency": "$urgency",
    "justification": "$justification",
    "estimated_duration": "$duration",
    "required_approval": "$required_approval",
    "requested_by": "$(whoami)",
    "request_time": "$(date -Iseconds)",
    "status": "pending_approval"
}
EOF
    
    echo "Emergency request created"
}

request_emergency_approval() {
    local change_id="$1"
    local approver="$2"
    local max_response_time="$3"
    
    # Send immediate notification to approver
    send_emergency_notification "$change_id" \
        "Emergency maintenance approval required within ${max_response_time} minutes" \
        "critical"
    
    # Create countdown timer
    countdown_seconds=$((max_response_time * 60))
    
    echo "Approval requested from $approver"
    echo "Response required within $max_response_time minutes"
    
    # Monitor for approval
    for ((i=countdown_seconds; i>0; i-=60)); do
        sleep 60
        remaining_minutes=$((i/60))
        echo "Approval response required in ${remaining_minutes} minutes"
        
        # Check if approval received
        if [ -f "approvals/${change_id}_approved.txt" ]; then
            echo "Emergency maintenance approved"
            return 0
        fi
    done
    
    echo "Approval response timeout"
    return 1
}
```

### Rapid Response Maintenance
```bash
# Rapid response maintenance execution
execute_rapid_response_maintenance() {
    local change_id="$1"
    local estimated_duration="$2"
    
    echo "=== Rapid Response Maintenance Execution ==="
    echo "Change ID: $change_id"
    echo "Estimated Duration: $estimated_duration minutes"
    
    # Immediate notifications
    send_rapid_response_notifications "$change_id" "started"
    
    # Execute maintenance steps
    local step=1
    local total_steps=5
    
    # Step 1: Enable maintenance mode
    echo "Step $step/$total_steps: Enabling maintenance mode..."
    enable_maintenance_mode
    ((step++))
    
    # Step 2: Execute change
    echo "Step $step/$total_steps: Executing change..."
    execute_change_procedure "$change_id"
    ((step++))
    
    # Step 3: Validate change
    echo "Step $step/$total_steps: Validating change..."
    validate_change_result
    ((step++))
    
    # Step 4: Performance check
    echo "Step $step/$total_steps: Performance check..."
    check_system_performance
    ((step++))
    
    # Step 5: Disable maintenance mode
    echo "Step $step/$total_steps: Disabling maintenance mode..."
    disable_maintenance_mode
    ((step++))
    
    # Send completion notification
    send_rapid_response_notifications "$change_id" "completed" \
        "Completed in $(calculate_elapsed_time) minutes"
    
    echo "Rapid response maintenance completed"
}

enable_maintenance_mode() {
    # Update load balancer to maintenance page
    aws elbv2 modify-listener \
        --listener-arn $MAINTENANCE_LISTENER_ARN \
        --default-actions Type=fixed-response,FixedResponseConfig='{MessageBody="System maintenance in progress",StatusCode="503",ContentType="text/plain"}'
    
    # Update monitoring
    curl -X POST -H "Authorization: Bearer $MONITORING_TOKEN" \
        https://monitoring.sovr.ai/api/v1/incidents \
        -d '{"title":"Scheduled Maintenance","status":"investigating","severity":"info"}'
    
    echo "Maintenance mode enabled"
}

disable_maintenance_mode() {
    # Restore normal load balancer behavior
    aws elbv2 modify-listener \
        --listener-arn $MAINTENANCE_LISTENER_ARN \
        --default-actions Type=forward,TargetGroupArn=$NORMAL_TARGET_GROUP_ARN
    
    # Update monitoring
    curl -X PATCH -H "Authorization: Bearer $MONITORING_TOKEN" \
        https://monitoring.sovr.ai/api/v1/incidents/$(cat maintenance_incident_id.txt) \
        -d '{"status":"resolved"}'
    
    echo "Maintenance mode disabled"
}
```

## Maintenance Coordination

### Stakeholder Communication
```bash
# Coordinate maintenance communications
coordinate_maintenance_communications() {
    local change_id="$1"
    local start_time="$2"
    local duration="$3"
    local impact_level="$4"
    
    echo "=== Maintenance Coordination ==="
    
    # Create communication timeline
    create_communication_timeline "$change_id" "$start_time" "$duration" "$impact_level"
    
    # Send advance notifications
    send_advance_notifications "$change_id" "$start_time" "$duration" "$impact_level"
    
    # Schedule real-time updates
    schedule_maintenance_updates "$change_id" "$start_time" "$duration"
    
    # Coordinate with support teams
    coordinate_support_teams "$change_id" "$start_time" "$duration"
    
    # Prepare status page updates
    prepare_status_page_updates "$change_id"
    
    echo "Maintenance coordination completed"
}

send_advance_notifications() {
    local change_id="$1"
    local start_time="$2"
    local duration="$3"
    local impact_level="$4"
    
    # Calculate notification timings
    local start_timestamp=$(date -d "$start_time" +%s)
    local current_timestamp=$(date +%s)
    local notification_times=(
        $((start_timestamp - 604800))  # 1 week before
        $((start_timestamp - 86400))   # 1 day before
        $((start_timestamp - 7200))    # 2 hours before
        $((start_timestamp - 600))     # 10 minutes before
    )
    
    # Create notification schedule
    for notification_time in "${notification_times[@]}"; do
        local time_until=$((notification_time - current_timestamp))
        if [ $time_until -gt 0 ]; then
            echo "Scheduling notification for $(date -d @$notification_time)"
            # In production, use cron or job scheduler
        fi
    done
    
    # Immediate notifications for high-impact changes
    if [[ "$impact_level" == "high" || "$impact_level" == "critical" ]]; then
        send_immediate_notifications "$change_id" "$start_time" "$duration"
    fi
}

send_immediate_notifications() {
    local change_id="$1"
    local start_time="$2"
    local duration="$3"
    
    # Email notifications
    {
        echo "Subject: [URGENT] Scheduled Maintenance - $change_id"
        echo "To: all-staff@sovr.ai, customers@sovr.ai"
        echo "X-Priority: 1"
        echo ""
        echo "Scheduled Maintenance Notice"
        echo "=============================="
        echo "Change ID: $change_id"
        echo "Start Time: $start_time"
        echo "Duration: $duration minutes"
        echo "Impact: Service may be temporarily unavailable"
        echo ""
        echo "Please plan accordingly."
    } | sendmail all-staff@sovr.ai customers@sovr.ai
    
    # Slack notifications
    curl -X POST -H 'Content-type: application/json' \
        --data "{
            \"channel\": \"#announcements\",
            \"text\": \"📢 Scheduled Maintenance Notice\",
            \"attachments\": [{
                \"color\": \"warning\",
                \"fields\": [{
                    \"title\": \"Change ID\",
                    \"value\": \"$change_id\",
                    \"short\": true
                }, {
                    \"title\": \"Start Time\",
                    \"value\": \"$start_time\",
                    \"short\": true
                }, {
                    \"title\": \"Duration\",
                    \"value\": \"$duration minutes\",
                    \"short\": true
                }]
            }]
        }" \
        $SLACK_WEBHOOK_URL
    
    # Status page update
    curl -X POST -H 'Authorization: Bearer $STATUS_PAGE_TOKEN' \
        https://status.sovr.ai/api/v1/incidents \
        -d "{
            \"name\": \"Scheduled Maintenance - $change_id\",
            \"status\": \"scheduled\",
            \"body\": \"Scheduled maintenance window starting at $start_time for approximately $duration minutes\"
        }"
}
```

### Maintenance Status Tracking
```bash
# Track maintenance status
track_maintenance_status() {
    local change_id="$1"
    
    echo "=== Maintenance Status Tracking ==="
    
    # Create status tracking file
    cat > "maintenance/status/${change_id}.json" << EOF
{
    "change_id": "$change_id",
    "status": "scheduled",
    "start_time": null,
    "end_time": null,
    "actual_duration": null,
    "updates": [],
    "issues": [],
    "steps_completed": [],
    "current_step": null
}
EOF
    
    # Monitor maintenance progress
    monitor_maintenance_progress "$change_id"
}

monitor_maintenance_progress() {
    local change_id="$1"
    
    # Get maintenance details
    start_time=$(jq -r '.start_time' "maintenance/status/${change_id}.json")
    
    # Wait for maintenance to begin
    while [ -z "$start_time" ] || [ "$(date -d "$start_time" +%s)" -gt "$(date +%s)" ]; do
        sleep 30
        start_time=$(jq -r '.start_time' "maintenance/status/${change_id}.json")
    done
    
    echo "Maintenance started, monitoring progress..."
    
    # Monitor until completion
    while true; do
        current_status=$(jq -r '.status' "maintenance/status/${change_id}.json")
        
        case "$current_status" in
            "completed")
                echo "Maintenance completed"
                break
            ;;
            "failed")
                echo "Maintenance failed"
                handle_maintenance_failure "$change_id"
                break
            ;;
            *)
                sleep 30
                ;;
        esac
    done
}

update_maintenance_status() {
    local change_id="$1"
    local status="$2"
    local details="${3:-}"
    
    # Update status file
    jq ".status = \"$status\"" "maintenance/status/${change_id}.json" > \
        "maintenance/status/${change_id}.tmp"
    mv "maintenance/status/${change_id}.tmp" \
        "maintenance/status/${change_id}.json"
    
    # Add timestamp if not set
    if [[ "$status" == "in_progress" && -z "$(jq -r '.start_time' "maintenance/status/${change_id}.json")" ]]; then
        jq ".start_time = \"$(date -Iseconds)\"" \
            "maintenance/status/${change_id}.json" > \
            "maintenance/status/${change_id}.tmp"
        mv "maintenance/status/${change_id}.tmp" \
            "maintenance/status/${change_id}.json"
    fi
    
    # Add update log
    if [ -n "$details" ]; then
        jq ".updates += [{\"time\": \"$(date -Iseconds)\", \"status\": \"$status\", \"details\": \"$details\"}]" \
            "maintenance/status/${change_id}.json" > \
            "maintenance/status/${change_id}.tmp"
        mv "maintenance/status/${change_id}.tmp" \
            "maintenance/status/${change_id}.json"
    fi
    
    # Send status update
    send_status_update_notification "$change_id" "$status" "$details"
}
```

## Maintenance Calendar Management

### Calendar Integration
```bash
# Create maintenance calendar
create_maintenance_calendar() {
    local year="${1:-2025}"
    
    echo "=== Creating Maintenance Calendar $year ==="
    
    # Create calendar directory
    mkdir -p "calendar/${year}"
    
    # Generate standard maintenance windows
    generate_standard_windows "$year"
    
    # Generate special windows
    generate_special_windows "$year"
    
    # Create ICS calendar file
    create_ics_calendar "$year"
    
    # Export to various formats
    export_calendar_formats "$year"
    
    echo "Maintenance calendar created for $year"
}

generate_standard_windows() {
    local year="$1"
    
    # Monthly maintenance windows
    for month in {01..12}; do
        local first_sunday=$(date -d "$year-$month-01" +%u)
        if [ $first_sunday -eq 7 ]; then
            first_sunday_date="$year-$month-01"
        else
            days_until_sunday=$((7 - first_sunday + 1))
            first_sunday_date=$(date -d "$year-$month-01 +${days_until_sunday} days" +%Y-%m-%d)
        fi
        
        echo "$first_sunday_date:Monthly Maintenance Window" >> "calendar/${year}/standard_windows.txt"
    done
    
    # Weekly windows
    echo "Saturday:Weekend Maintenance Window" >> "calendar/${year}/standard_windows.txt"
    echo "Wednesday:Weekday Night Window" >> "calendar/${year}/standard_windows.txt"
}

create_ics_calendar() {
    local year="$1"
    
    cat > "calendar/${year}/maintenance_calendar.ics" << 'EOF'
BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//SOVR//Maintenance Windows//EN
X-WR-CALNAME:SOVR Maintenance Windows
X-WR-TIMEZONE:America/New_York
EOF
    
    # Add standard maintenance windows
    while IFS= read -r line; do
        local date=$(echo "$line" | cut -d':' -f1)
        local description=$(echo "$line" | cut -d':' -f2-)
        
        cat >> "calendar/${year}/maintenance_calendar.ics" << EOF
BEGIN:VEVENT
UID:maintenance-$date@sovr.ai
DTSTAMP:$(date -u +%Y%m%dT%H%M%SZ)
DTSTART:$date"T02:00:00"
DTEND:$date"T06:00:00"
SUMMARY:$description
DESCRIPTION:Standard maintenance window for SOVR platform updates
CATEGORIES:MAINTENANCE,WINDOW
TRANSP:TRANSPARENT
END:VEVENT
EOF
    done < "calendar/${year}/standard_windows.txt"
    
    echo "END:VCALENDAR" >> "calendar/${year}/maintenance_calendar.ics"
    
    echo "ICS calendar created"
}
```

## Contact Information
- **Maintenance Coordinator**: maintenance@sovr.ai
- **Scheduling Manager**: scheduling@sovr.ai
- **Emergency Maintenance**: emergency-maintenance@sovr.ai
- **24/7 Operations**: +1-555-OPS-24/7

## Revision History
| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-10-30 | SOVR DevOps | Initial version |

---
*This document is part of the SOVR Operations Manual. For questions or updates, contact the Operations team.*