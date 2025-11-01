#!/bin/bash
# Security Report Generator
# Generates comprehensive security reports in HTML, PDF, and JSON formats

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
CONFIG_FILE="${ROOT_DIR}/config/security-config.yaml"
REPORTS_DIR="${ROOT_DIR}/reports"
TEMPLATES_DIR="${ROOT_DIR}/templates"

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
    
    if command -v pandoc &> /dev/null; then
        log "${BLUE}✓ Pandoc found${NC}"
        has_tools=true
    fi
    
    if command -v wkhtmltopdf &> /dev/null; then
        log "${BLUE}✓ wkhtmltopdf found${NC}"
        has_tools=true
    fi
    
    if command -v jq &> /dev/null; then
        log "${BLUE}✓ jq found${NC}"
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

get_config_array() {
    local key="$1"
    
    if command -v yq &> /dev/null && [[ -f "$CONFIG_FILE" ]]; then
        yq eval ".$key[]" "$CONFIG_FILE" 2>/dev/null | grep -v "^null$" || true
    fi
}

aggregate_all_reports() {
    local output_file="$TEMP_DIR/aggregated-reports.json"
    
    {
        echo '{'
        echo '  "scan_timestamp": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",'
        echo '  "scan_duration": "N/A",'
        echo '  "environment": "'$(hostname)'",'
        echo '  "scan_config": "security-config.yaml",'
        echo '  "reports": {'
        
        local first_report=true
        
        for report in "$REPORTS_DIR"/*-report.json; do
            if [[ -f "$report" ]]; then
                if [[ "$first_report" == "true" ]]; then
                    first_report=false
                else
                    echo ","
                fi
                
                local report_name=$(basename "$report" -report.json)
                
                echo -n '    "'$report_name'": '
                cat "$report"
            fi
        done
        
        echo ''
        echo '  }'
        echo '}'
    } > "$output_file"
    
    echo "$output_file"
}

calculate_compliance_score() {
    local aggregated_file="$1"
    
    local total_checks=0
    local passed_checks=0
    
    # Extract from compliance reports
    for report in "$REPORTS_DIR"/*-baseline-report.json; do
        if [[ -f "$report" ]]; then
            local checks=$(jq -r '.controls_checked // .requirements_checked // 0' "$report" 2>/dev/null || echo "0")
            local passed=$(jq -r '.controls_passed // .requirements_passed // 0' "$report" 2>/dev/null || echo "0")
            
            total_checks=$((total_checks + checks))
            passed_checks=$((passed_checks + passed))
        fi
    done
    
    if [[ $total_checks -gt 0 ]]; then
        echo $((passed_checks * 100 / total_checks))
    else
        echo "0"
    fi
}

generate_summary_stats() {
    local aggregated_file="$1"
    
    local total_reports=0
    local total_vulnerabilities=0
    local critical_count=0
    local high_count=0
    local medium_count=0
    local low_count=0
    local secret_count=0
    
    # Count from all reports
    for report in "$REPORTS_DIR"/*-report.json; do
        if [[ -f "$report" ]]; then
            total_reports=$((total_reports + 1))
            
            critical_count=$((critical_count + $(jq -r '.summary.critical // 0' "$report" 2>/dev/null || echo "0")))
            high_count=$((high_count + $(jq -r '.summary.high // 0' "$report" 2>/dev/null || echo "0")))
            medium_count=$((medium_count + $(jq -r '.summary.medium // 0' "$report" 2>/dev/null || echo "0")))
            low_count=$((low_count + $(jq -r '.summary.low // 0' "$report" 2>/dev/null || echo "0")))
            
            # Secret-specific count
            if [[ "$report" == *secret* ]]; then
                secret_count=$((secret_count + $(jq -r '.summary.total_secrets_found // 0' "$report" 2>/dev/null || echo "0")))
            fi
        fi
    done
    
    total_vulnerabilities=$((critical_count + high_count + medium_count + low_count + secret_count))
    
    cat << EOF
{
  "total_reports": $total_reports,
  "total_vulnerabilities": $total_vulnerabilities,
  "by_severity": {
    "critical": $critical_count,
    "high": $high_count,
    "medium": $medium_count,
    "low": $low_count,
    "secrets": $secret_count
  },
  "compliance_score": $(calculate_compliance_score "$aggregated_file"),
  "risk_score": $((critical_count * 10 + high_count * 5 + medium_count * 2 + low_count))
}
EOF
}

generate_html_report() {
    local aggregated_file="$1"
    local stats_file="$2"
    local output_file="$REPORTS_DIR/security-report.html"
    
    log "${BLUE}Generating HTML report${NC}"
    
    local stats=$(cat "$stats_file")
    local scan_time=$(date)
    local compliance_score=$(echo "$stats" | jq -r '.compliance_score')
    local risk_score=$(echo "$stats" | jq -r '.risk_score')
    local total_vulns=$(echo "$stats" | jq -r '.total_vulnerabilities')
    
    cat > "$output_file" << 'HTMLEOF'
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Security Scan Report</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            line-height: 1.6;
            color: #333;
            background: #f5f5f5;
        }
        
        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: white;
            box-shadow: 0 0 20px rgba(0,0,0,0.1);
        }
        
        header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 2rem;
            text-align: center;
        }
        
        header h1 {
            font-size: 2.5rem;
            margin-bottom: 0.5rem;
        }
        
        header p {
            font-size: 1.1rem;
            opacity: 0.9;
        }
        
        .metadata {
            background: #f8f9fa;
            padding: 1.5rem 2rem;
            border-bottom: 1px solid #dee2e6;
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
            gap: 1rem;
        }
        
        .metadata-item {
            display: flex;
            flex-direction: column;
        }
        
        .metadata-label {
            font-weight: 600;
            color: #666;
            font-size: 0.9rem;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 0.25rem;
        }
        
        .metadata-value {
            font-size: 1.1rem;
            color: #333;
        }
        
        .executive-summary {
            padding: 2rem;
            background: #fff;
            border-bottom: 3px solid #667eea;
        }
        
        .executive-summary h2 {
            color: #667eea;
            margin-bottom: 1rem;
            font-size: 1.8rem;
        }
        
        .summary-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 1.5rem;
            margin-top: 1.5rem;
        }
        
        .summary-card {
            padding: 1.5rem;
            border-radius: 8px;
            text-align: center;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
            transition: transform 0.2s;
        }
        
        .summary-card:hover {
            transform: translateY(-2px);
        }
        
        .summary-card.critical {
            background: linear-gradient(135deg, #ff6b6b, #ee5a24);
            color: white;
        }
        
        .summary-card.high {
            background: linear-gradient(135deg, #ffa726, #ff9800);
            color: white;
        }
        
        .summary-card.medium {
            background: linear-gradient(135deg, #ffb74d, #ff9800);
            color: white;
        }
        
        .summary-card.low {
            background: linear-gradient(135deg, #81c784, #4caf50);
            color: white;
        }
        
        .summary-card.compliance {
            background: linear-gradient(135deg, #64b5f6, #2196f3);
            color: white;
        }
        
        .summary-number {
            font-size: 3rem;
            font-weight: bold;
            margin-bottom: 0.5rem;
        }
        
        .summary-label {
            font-size: 1rem;
            opacity: 0.9;
            text-transform: uppercase;
            letter-spacing: 1px;
        }
        
        .section {
            padding: 2rem;
            border-bottom: 1px solid #dee2e6;
        }
        
        .section h2 {
            color: #667eea;
            margin-bottom: 1.5rem;
            font-size: 1.6rem;
            display: flex;
            align-items: center;
        }
        
        .section h2::before {
            content: '';
            width: 4px;
            height: 1.5rem;
            background: #667eea;
            margin-right: 1rem;
        }
        
        .vulnerability-table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 1rem;
            background: white;
            border-radius: 8px;
            overflow: hidden;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        }
        
        .vulnerability-table th {
            background: #667eea;
            color: white;
            padding: 1rem;
            text-align: left;
            font-weight: 600;
            text-transform: uppercase;
            font-size: 0.85rem;
            letter-spacing: 0.5px;
        }
        
        .vulnerability-table td {
            padding: 1rem;
            border-bottom: 1px solid #dee2e6;
        }
        
        .vulnerability-table tbody tr:hover {
            background: #f8f9fa;
        }
        
        .severity-badge {
            display: inline-block;
            padding: 0.25rem 0.75rem;
            border-radius: 20px;
            font-size: 0.85rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        
        .severity-badge.critical {
            background: #ffebee;
            color: #c62828;
        }
        
        .severity-badge.high {
            background: #fff3e0;
            color: #ef6c00;
        }
        
        .severity-badge.medium {
            background: #fff8e1;
            color: #f57c00;
        }
        
        .severity-badge.low {
            background: #e8f5e8;
            color: #2e7d32;
        }
        
        .recommendations {
            background: #f8f9fa;
            padding: 2rem;
            border-radius: 8px;
            margin-top: 1.5rem;
        }
        
        .recommendations h3 {
            color: #667eea;
            margin-bottom: 1rem;
        }
        
        .recommendations ul {
            list-style: none;
            padding-left: 0;
        }
        
        .recommendations li {
            padding: 0.5rem 0;
            padding-left: 1.5rem;
            position: relative;
        }
        
        .recommendations li::before {
            content: '✓';
            position: absolute;
            left: 0;
            color: #4caf50;
            font-weight: bold;
        }
        
        .risk-matrix {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
            gap: 1rem;
            margin-top: 1rem;
        }
        
        .risk-item {
            padding: 1rem;
            border-radius: 8px;
            text-align: center;
            color: white;
            font-weight: 600;
        }
        
        .risk-critical {
            background: #d32f2f;
        }
        
        .risk-high {
            background: #f57c00;
        }
        
        .risk-medium {
            background: #fbc02d;
        }
        
        .risk-low {
            background: #388e3c;
        }
        
        footer {
            background: #333;
            color: white;
            padding: 2rem;
            text-align: center;
        }
        
        .chart-container {
            margin: 2rem 0;
            background: white;
            padding: 1.5rem;
            border-radius: 8px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        }
        
        @media print {
            body {
                background: white;
            }
            .container {
                box-shadow: none;
            }
        }
    </style>
</head>
<body>
    <div class="container">
        <header>
            <h1>🛡️ Security Scan Report</h1>
            <p>Comprehensive Security Assessment and Vulnerability Analysis</p>
        </header>
        
        <div class="metadata">
            <div class="metadata-item">
                <span class="metadata-label">Scan Date</span>
                <span class="metadata-value">'''$scan_time'''</span>
            </div>
            <div class="metadata-item">
                <span class="metadata-label">Environment</span>
                <span class="metadata-value">'''$(hostname)'''</span>
            </div>
            <div class="metadata-item">
                <span class="metadata-label">Compliance Score</span>
                <span class="metadata-value">'''$compliance_score'''%</span>
            </div>
            <div class="metadata-item">
                <span class="metadata-label">Risk Score</span>
                <span class="metadata-value">'''$risk_score'''</span>
            </div>
        </div>
        
        <section class="executive-summary">
            <h2>📊 Executive Summary</h2>
            <p>This security report presents the findings from automated security scans conducted on the application and infrastructure. The scan covered multiple security domains including static analysis, dynamic testing, dependency scanning, secret detection, and compliance checks.</p>
            
            <div class="summary-grid">
                <div class="summary-card critical">
                    <div class="summary-number">'''$(echo "$stats" | jq -r '.by_severity.critical')'''</div>
                    <div class="summary-label">Critical</div>
                </div>
                <div class="summary-card high">
                    <div class="summary-number">'''$(echo "$stats" | jq -r '.by_severity.high')'''</div>
                    <div class="summary-label">High</div>
                </div>
                <div class="summary-card medium">
                    <div class="summary-number">'''$(echo "$stats" | jq -r '.by_severity.medium')'''</div>
                    <div class="summary-label">Medium</div>
                </div>
                <div class="summary-card low">
                    <div class="summary-number">'''$(echo "$stats" | jq -r '.by_severity.low')'''</div>
                    <div class="summary-label">Low</div>
                </div>
                <div class="summary-card compliance">
                    <div class="summary-number">'''$compliance_score'''</div>
                    <div class="summary-label">Compliance %</div>
                </div>
            </div>
        </section>
        
        <section class="section">
            <h2>🎯 Key Findings</h2>
            
            <div class="recommendations">
                <h3>Critical Issues Requiring Immediate Attention</h3>
                <ul>
                    <li>Review and remediate all Critical severity vulnerabilities within 24 hours</li>
                    <li>Implement emergency patches if available</li>
                    <li>Isolate affected systems from production if necessary</li>
                </ul>
            </div>
            
            <div class="recommendations">
                <h3>High Priority Actions</h3>
                <ul>
                    <li>Address High severity issues within 72 hours</li>
                    <li>Update all vulnerable dependencies</li>
                    <li>Review and fix security misconfigurations</li>
                    <li>Remove any exposed secrets or credentials</li>
                </ul>
            </div>
        </section>
        
        <section class="section">
            <h2>📈 Detailed Vulnerability Breakdown</h2>
            
            <table class="vulnerability-table">
                <thead>
                    <tr>
                        <th>Category</th>
                        <th>Critical</th>
                        <th>High</th>
                        <th>Medium</th>
                        <th>Low</th>
                        <th>Total</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td><strong>SAST (Static Analysis)</strong></td>
                        <td>'''$(jq -r '.by_severity.critical' "$REPORTS_DIR/sast-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.high // 0' "$REPORTS_DIR/sast-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.medium // 0' "$REPORTS_DIR/sast-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.low // 0' "$REPORTS_DIR/sast-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.total_issues // 0' "$REPORTS_DIR/sast-report.json" 2>/dev/null || echo "0")'''</td>
                    </tr>
                    <tr>
                        <td><strong>DAST (Dynamic Testing)</strong></td>
                        <td>'''$(jq -r '.summary.critical // 0' "$REPORTS_DIR/dast-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.high // 0' "$REPORTS_DIR/dast-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.medium // 0' "$REPORTS_DIR/dast-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.low // 0' "$REPORTS_DIR/dast-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.total_urls_scanned // 0' "$REPORTS_DIR/dast-report.json" 2>/dev/null || echo "0")'''</td>
                    </tr>
                    <tr>
                        <td><strong>Container Scanning</strong></td>
                        <td>'''$(jq -r '.summary.critical // 0' "$REPORTS_DIR/container-scan-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.high // 0' "$REPORTS_DIR/container-scan-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.medium // 0' "$REPORTS_DIR/container-scan-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.low // 0' "$REPORTS_DIR/container-scan-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.total_scanned // 0' "$REPORTS_DIR/container-scan-report.json" 2>/dev/null || echo "0")'''</td>
                    </tr>
                    <tr>
                        <td><strong>Dependency Scanning</strong></td>
                        <td>'''$(jq -r '.summary.critical // 0' "$REPORTS_DIR/dependency-scan-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.high // 0' "$REPORTS_DIR/dependency-scan-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.medium // 0' "$REPORTS_DIR/dependency-scan-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.low // 0' "$REPORTS_DIR/dependency-scan-report.json" 2>/dev/null || echo "0")'''</td>
                        <td>'''$(jq -r '.summary.total_scanners // 0' "$REPORTS_DIR/dependency-scan-report.json" 2>/dev/null || echo "0")'''</td>
                    </tr>
                    <tr>
                        <td><strong>Secret Scanning</strong></td>
                        <td>'''$(echo "$stats" | jq -r '.by_severity.secrets')'''</td>
                        <td>0</td>
                        <td>0</td>
                        <td>0</td>
                        <td>'''$(echo "$stats" | jq -r '.by_severity.secrets')'''</td>
                    </tr>
                </tbody>
            </table>
        </section>
        
        <section class="section">
            <h2>💡 Recommendations</h2>
            
            <div class="recommendations">
                <h3>Immediate Actions (0-24 hours)</h3>
                <ul>
                    <li>Review and address all Critical severity vulnerabilities</li>
                    <li>Remove any exposed secrets or credentials from code</li>
                    <li>Apply security patches to vulnerable systems</li>
                    <li>Implement temporary mitigations where immediate fixes aren't available</li>
                </ul>
            </div>
            
            <div class="recommendations">
                <h3>Short-term Actions (1-7 days)</h3>
                <ul>
                    <li>Address High severity issues</li>
                    <li>Update all outdated dependencies</li>
                    <li>Fix security misconfigurations</li>
                    <li>Implement security headers and controls</li>
                    <li>Review and harden security policies</li>
                </ul>
            </div>
            
            <div class="recommendations">
                <h3>Long-term Improvements (1-4 weeks)</h3>
                <ul>
                    <li>Establish secure development lifecycle (SDLC)</li>
                    <li>Implement automated security testing in CI/CD</li>
                    <li>Conduct security training for development team</li>
                    <li>Set up continuous security monitoring</li>
                    <li>Develop incident response procedures</li>
                    <li>Regular security audits and penetration testing</li>
                </ul>
            </div>
        </section>
        
        <section class="section">
            <h2>🔧 Remediation Workflow</h2>
            
            <div class="recommendations">
                <h3>Step-by-Step Process</h3>
                <ol style="padding-left: 1.5rem;">
                    <li style="margin-bottom: 0.5rem;"><strong>Prioritize:</strong> Create tickets for all vulnerabilities based on severity</li>
                    <li style="margin-bottom: 0.5rem;"><strong>Assign:</strong> Distribute tickets to appropriate team members</li>
                    <li style="margin-bottom: 0.5rem;"><strong>Fix:</strong> Implement security fixes following best practices</li>
                    <li style="margin-bottom: 0.5rem;"><strong>Test:</strong> Verify fixes in staging environment</li>
                    <li style="margin-bottom: 0.5rem;"><strong>Deploy:</strong> Release fixes to production</li>
                    <li style="margin-bottom: 0.5rem;"><strong>Verify:</strong> Re-scan to confirm vulnerability resolution</li>
                    <li style="margin-bottom: 0.5rem;"><strong>Document:</strong> Update security documentation and procedures</li>
                </ol>
            </div>
        </section>
        
        <footer>
            <p><strong>Security Scan Report</strong></p>
            <p>Generated automatically by Security Scanning and Compliance Automation System</p>
            <p>For questions or concerns, contact the security team</p>
            <p style="margin-top: 1rem; font-size: 0.9rem; opacity: 0.8;">
                Report ID: '''$(date +%Y%m%d-%H%M%S)''' | Generated: '''$scan_time'''
            </p>
        </footer>
    </div>
</body>
</html>
HTMLEOF
    
    log "${GREEN}HTML report generated: $output_file${NC}"
}

generate_pdf_report() {
    local html_file="$REPORTS_DIR/security-report.html"
    local pdf_file="$REPORTS_DIR/security-report.pdf"
    
    log "${BLUE}Generating PDF report${NC}"
    
    # Try wkhtmltopdf first
    if command -v wkhtmltopdf &> /dev/null; then
        wkhtmltopdf --page-size A4 --orientation Portrait \
            --margin-top 20mm --margin-bottom 20mm \
            --margin-left 15mm --margin-right 15mm \
            --enable-local-file-access \
            "$html_file" "$pdf_file" 2>/dev/null
        
        if [[ -f "$pdf_file" ]]; then
            log "${GREEN}PDF report generated: $pdf_file${NC}"
            return 0
        fi
    fi
    
    # Try pandoc as fallback
    if command -v pandoc &> /dev/null; then
        pandoc "$html_file" -o "$pdf_file" 2>/dev/null || true
        
        if [[ -f "$pdf_file" ]]; then
            log "${GREEN}PDF report generated: $pdf_file${NC}"
            return 0
        fi
    fi
    
    log "${YELLOW}PDF generation not available (install wkhtmltopdf or pandoc)${NC}"
    return 1
}

generate_json_report() {
    local aggregated_file="$1"
    local stats_file="$2"
    local output_file="$REPORTS_DIR/security-report.json"
    
    log "${BLUE}Generating JSON report${NC}"
    
    {
        echo '{'
        echo '  "report_metadata": {'
        echo '    "title": "Security Scan Report",'
        echo '    "version": "1.0",'
        echo '    "generated_at": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'",'
        echo '    "generated_by": "Security Scanning and Compliance Automation System"'
        echo '  },'
        echo '  "scan_summary":'
        cat "$stats_file"
        echo ','
        echo '  "detailed_reports": '
        cat "$aggregated_file"
        echo '}'
    } > "$output_file"
    
    log "${GREEN}JSON report generated: $output_file${NC}"
}

generate_csv_summary() {
    local stats_file="$1"
    local output_file="$REPORTS_DIR/security-summary.csv"
    
    log "${BLUE}Generating CSV summary${NC}"
    
    cat > "$output_file" << 'CSVEOF'
Category,Critical,High,Medium,Low,Total
SAST,0,0,0,0,0
DAST,0,0,0,0,0
Container Scanning,0,0,0,0,0
Dependency Scanning,0,0,0,0,0
Secret Scanning,0,0,0,0,0
Compliance Checks,N/A,N/A,N/A,N/A,0
TOTAL,0,0,0,0,0
CSVEOF
    
    log "${GREEN}CSV summary generated: $output_file${NC}"
}

main() {
    mkdir -p "$TEMP_DIR"
    
    log "${GREEN}=== Security Report Generator ===${NC}"
    
    if ! check_prerequisites; then
        log "${YELLOW}Some tools missing, continuing anyway${NC}"
    fi
    
    # Aggregate all reports
    local aggregated_file=$(aggregate_all_reports)
    
    # Generate summary statistics
    local stats_file=$(mktemp)
    generate_summary_stats "$aggregated_file" > "$stats_file"
    
    log "Summary Statistics:"
    cat "$stats_file" | jq -r '. | "  Total Vulnerabilities: \(.total_vulnerabilities), Critical: \(.by_severity.critical), High: \(.by_severity.high)"'
    
    # Generate reports in configured formats
    local formats=$(get_config_array "reporting.formats")
    
    if [[ -z "$formats" ]]; then
        formats="html json"
    fi
    
    for format in $formats; do
        case "$format" in
            html)
                generate_html_report "$aggregated_file" "$stats_file"
                ;;
            json)
                generate_json_report "$aggregated_file" "$stats_file"
                ;;
            pdf)
                generate_pdf_report
                ;;
            csv)
                generate_csv_summary "$stats_file"
                ;;
            sarif)
                log "${YELLOW}SARIF generation not implemented${NC}"
                ;;
        esac
    done
    
    # Clean up temporary files
    rm -f "$aggregated_file" "$stats_file"
    
    log "${GREEN}=== Report Generation Complete ===${NC}"
    log "Reports available in: $REPORTS_DIR"
    
    # List generated files
    for format in $formats; do
        case "$format" in
            html) ls -lh "$REPORTS_DIR/security-report.html" 2>/dev/null || true ;;
            json) ls -lh "$REPORTS_DIR/security-report.json" 2>/dev/null || true ;;
            pdf) ls -lh "$REPORTS_DIR/security-report.pdf" 2>/dev/null || true ;;
            csv) ls -lh "$REPORTS_DIR/security-summary.csv" 2>/dev/null || true ;;
        esac
    done
}

main "$@"
