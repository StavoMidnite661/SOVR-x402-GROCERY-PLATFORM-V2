#!/bin/bash

# Chaos Engineering Test Script for SOVR Financial Platform
# This script tests system resilience under failure conditions

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
BASE_URL="${BASE_URL:-http://localhost:3000}"
TEST_DURATION="${TEST_DURATION:-300}" # 5 minutes default
CHAOS_RESULTS_DIR="./reports/chaos"

# Create results directory
mkdir -p "$CHAOS_RESULTS_DIR"

# Logging function
log() {
    echo -e "${GREEN}[$(date +'%Y-%m-%d %H:%M:%S')]${NC} $1"
}

log_error() {
    echo -e "${RED}[$(date +'%Y-%m-%d %H:%M:%S')] ERROR:${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[$(date +'%Y-%m-%d %H:%M:%S')] WARNING:${NC} $1"
}

# Function to check if service is running
check_service() {
    local service_name=$1
    local url=$2
    
    if curl -f -s "$url" > /dev/null 2>&1; then
        log "$service_name is running"
        return 0
    else
        log_error "$service_name is not responding"
        return 1
    fi
}

# Function to simulate service failure
simulate_service_failure() {
    local service_name=$1
    local port=$2
    
    log "Simulating failure of $service_name on port $port"
    
    # Kill the process on the specified port
    local pid=$(lsof -ti:$port 2>/dev/null || true)
    if [ ! -z "$pid" ]; then
        kill -9 $pid 2>/dev/null || true
        log "$service_name service stopped (PID: $pid)"
    else
        log_warning "No process found on port $port"
    fi
    
    sleep 5
}

# Function to simulate network latency
simulate_network_latency() {
    local delay_ms=$1
    
    log "Simulating network latency of ${delay_ms}ms"
    
    # Add network latency using tc (traffic control)
    sudo tc qdisc add dev lo root netem delay ${delay_ms}ms
    sleep 2
}

# Function to cleanup network latency
cleanup_network_latency() {
    log "Cleaning up network latency"
    sudo tc qdisc del dev lo root 2>/dev/null || true
}

# Function to simulate database connection failure
simulate_db_failure() {
    log "Simulating database connection failure"
    
    # Create a temporary iptables rule to block database port
    sudo iptables -A OUTPUT -p tcp --dport 5432 -j DROP
    sleep 5
}

# Function to cleanup database failure simulation
cleanup_db_failure() {
    log "Cleaning up database failure simulation"
    sudo iptables -D OUTPUT -p tcp --dport 5432 -j DROP 2>/dev/null || true
}

# Function to simulate high CPU load
simulate_high_cpu_load() {
    local duration=$1
    
    log "Simulating high CPU load for ${duration} seconds"
    
    # Generate CPU load using stress command or yes command
    timeout $duration yes > /dev/null &
    local pid=$!
    
    # Also use multiple CPU-intensive processes
    for i in {1..4}; do
        timeout $duration dd if=/dev/zero of=/dev/null &
    done
    
    log "High CPU load simulation started (PID: $pid)"
    sleep $duration
    
    # Cleanup
    pkill -f "yes" 2>/dev/null || true
    pkill -f "dd if=/dev/zero" 2>/dev/null || true
    log "High CPU load simulation stopped"
}

# Function to simulate memory exhaustion
simulate_memory_exhaustion() {
    local duration=$1
    
    log "Simulating memory exhaustion for ${duration} seconds"
    
    # Create memory pressure
    timeout $duration perl -e 'while(1){ $x .= "x" x 1000000 }' &
    local pid=$!
    
    log "Memory exhaustion simulation started (PID: $pid)"
    sleep $duration
    
    # Cleanup
    kill -9 $pid 2>/dev/null || true
    log "Memory exhaustion simulation stopped"
}

# Function to test service degradation
test_service_degradation() {
    local test_name=$1
    local endpoint=$2
    local duration=$3
    
    log "Testing service degradation: $test_name"
    
    local start_time=$(date +%s)
    local success_count=0
    local error_count=0
    local response_times=()
    
    while [ $(($(date +%s) - start_time)) -lt $duration ]; do
        local start_request=$(date +%s%3N)
        
        if response=$(curl -f -s -w "%{http_code}" -o /dev/null "$BASE_URL$endpoint" 2>/dev/null); then
            local end_request=$(date +%s%3N)
            local response_time=$((end_request - start_request))
            response_times+=($response_time)
            
            if [ "$response" = "200" ]; then
                ((success_count++))
            else
                ((error_count++))
            fi
        else
            ((error_count++))
        fi
        
        sleep 1
    done
    
    # Calculate statistics
    local total_requests=$((success_count + error_count))
    local success_rate=$(awk "BEGIN {printf \"%.2f\", ($success_count / $total_requests) * 100}")
    local avg_response_time=$(awk "BEGIN {printf \"%.2f\", ($(IFS='+'; echo "${response_times[*]}" | bc -l) / ${#response_times[@]})}")
    
    # Save results
    echo "$test_name,$success_rate,$avg_response_time,$success_count,$error_count" >> "$CHAOS_RESULTS_DIR/degradation-results.csv"
    
    log "Test completed: Success Rate: ${success_rate}%, Avg Response Time: ${avg_response_time}ms"
}

# Function to run chaos experiments
run_chaos_experiment() {
    local experiment_name=$1
    local setup_function=$2
    local cleanup_function=$3
    local test_duration=$4
    local endpoints=("${@:5}")
    
    log "Starting chaos experiment: $experiment_name"
    
    # Run baseline test
    log "Running baseline test..."
    test_service_degradation "${experiment_name}_baseline" "${endpoints[0]}" 60
    
    # Run setup
    $setup_function
    
    # Run degraded test
    log "Running degraded test..."
    for endpoint in "${endpoints[@]}"; do
        test_service_degradation "${experiment_name}_degraded" "$endpoint" $test_duration
        sleep 5
    done
    
    # Run recovery test
    log "Running recovery test..."
    $cleanup_function
    sleep 10
    test_service_degradation "${experiment_name}_recovery" "${endpoints[0]}" 60
    
    log "Chaos experiment completed: $experiment_name"
}

# Main chaos test execution
main() {
    log "Starting Chaos Engineering Tests for SOVR Financial Platform"
    log "Base URL: $BASE_URL"
    log "Test Duration: $TEST_DURATION seconds"
    log "Results Directory: $CHAOS_RESULTS_DIR"
    
    # Check if services are running
    log "Checking service health..."
    check_service "API Gateway" "$BASE_URL/api/health" || {
        log_error "API Gateway not responding. Please start services first."
        exit 1
    }
    
    # Initialize results file
    echo "test_name,success_rate,avg_response_time,success_count,error_count" > "$CHAOS_RESULTS_DIR/degradation-results.csv"
    
    # Run chaos experiments
    
    # 1. Service Failure Test
    log "\n=== Service Failure Test ==="
    run_chaos_experiment \
        "service_failure" \
        "simulate_service_failure API Gateway 3000" \
        "echo 'Service failure recovery - restart services manually'" \
        120 \
        "/api/accounts/health" \
        "/api/transactions/health" \
        "/api/wallets/health"
    
    # 2. Network Latency Test
    log "\n=== Network Latency Test ==="
    run_chaos_experiment \
        "network_latency" \
        "simulate_network_latency 500" \
        "cleanup_network_latency" \
        180 \
        "/api/accounts/search" \
        "/api/wallets/balance" \
        "/api/transactions"
    
    # 3. Database Connection Failure Test
    log "\n=== Database Connection Failure Test ==="
    run_chaos_experiment \
        "database_failure" \
        "simulate_db_failure" \
        "cleanup_db_failure" \
        180 \
        "/api/accounts/profile" \
        "/api/wallets/list" \
        "/api/transactions/history"
    
    # 4. High CPU Load Test
    log "\n=== High CPU Load Test ==="
    run_chaos_experiment \
        "high_cpu_load" \
        "simulate_high_cpu_load 120" \
        "echo 'CPU load cleanup - processes terminated'" \
        180 \
        "/api/accounts/search" \
        "/api/compliance/validate" \
        "/api/reports/generate"
    
    # 5. Memory Exhaustion Test
    log "\n=== Memory Exhaustion Test ==="
    run_chaos_experiment \
        "memory_exhaustion" \
        "simulate_memory_exhaustion 120" \
        "echo 'Memory cleanup - processes terminated'" \
        180 \
        "/api/accounts/profile" \
        "/api/wallets/details" \
        "/api/transactions/create"
    
    # Generate report
    log "\nGenerating chaos engineering report..."
    
    cat > "$CHAOS_RESULTS_DIR/chaos-report.md" << EOF
# Chaos Engineering Test Report

## Test Summary
- Test Duration: $TEST_DURATION seconds
- Base URL: $BASE_URL
- Timestamp: $(date)

## Test Results

### Baseline Performance
$(head -n 20 "$CHAOS_RESULTS_DIR/degradation-results.csv" | grep baseline)

### Service Failure Impact
$(grep service_failure "$CHAOS_RESULTS_DIR/degradation-results.csv")

### Network Latency Impact
$(grep network_latency "$CHAOS_RESULTS_DIR/degradation-results.csv")

### Database Failure Impact
$(grep database_failure "$CHAOS_RESULTS_DIR/degradation-results.csv")

### High CPU Load Impact
$(grep high_cpu_load "$CHAOS_RESULTS_DIR/degradation-results.csv")

### Memory Exhaustion Impact
$(grep memory_exhaustion "$CHAOS_RESULTS_DIR/degradation-results.csv")

## Key Findings

### Resilience Metrics
- Service availability under failure conditions
- Recovery time after fault injection
- Performance degradation analysis

### Recommendations
1. Implement circuit breakers for external service calls
2. Add timeout handling for database connections
3. Implement graceful degradation for non-critical features
4. Add monitoring and alerting for system health
5. Implement retry mechanisms with exponential backoff

## Detailed Results
See degradation-results.csv for detailed metrics.
EOF
    
    log "Chaos engineering test completed!"
    log "Results saved to: $CHAOS_RESULTS_DIR"
    log "Report available at: $CHAOS_RESULTS_DIR/chaos-report.md"
    
    # Cleanup
    cleanup_network_latency 2>/dev/null || true
    cleanup_db_failure 2>/dev/null || true
    
    log "All chaos tests completed successfully!"
}

# Handle script interruption
trap 'log_error "Chaos test interrupted"; cleanup_network_latency 2>/dev/null || true; cleanup_db_failure 2>/dev/null || true; exit 1' INT TERM

# Run main function
main "$@"
