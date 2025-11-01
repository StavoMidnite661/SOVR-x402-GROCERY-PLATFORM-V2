#!/bin/bash

# =============================================================================
# Monitoring Stack Deployment Script
# =============================================================================

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Logging functions
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# Check prerequisites
check_prerequisites() {
    log_info "Checking prerequisites..."
    
    if ! command -v docker &> /dev/null; then
        log_error "Docker is not installed. Please install Docker first."
        exit 1
    fi
    
    if ! command -v docker-compose &> /dev/null; then
        log_error "Docker Compose is not installed. Please install Docker Compose first."
        exit 1
    fi
    
    # Check available disk space (minimum 50GB)
    available_space=$(df / | awk 'NR==2 {print $4}')
    if [ "$available_space" -lt 52428800 ]; then  # 50GB in KB
        log_warning "Less than 50GB disk space available. Monitoring stack may run into issues."
        read -p "Continue anyway? (y/n): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            exit 1
        fi
    fi
    
    # Check available memory (minimum 8GB)
    if command -v free &> /dev/null; then
        available_memory=$(free -m | awk 'NR==2{print $2}')
        if [ "$available_memory" -lt 8192 ]; then  # 8GB in MB
            log_warning "Less than 8GB RAM available. Consider upgrading for better performance."
        fi
    fi
    
    log_success "Prerequisites check completed"
}

# Create necessary directories
create_directories() {
    log_info "Creating necessary directories..."
    
    mkdir -p data/{prometheus,alertmanager,grafana,elasticsearch,postgres,redis}
    mkdir -p logs/{prometheus,alertmanager,grafana}
    
    # Set proper permissions
    chown -R 472:472 data/grafana  # Grafana user
    chown -R 1000:1000 data/elasticsearch  # Elasticsearch user
    
    log_success "Directories created successfully"
}

# Setup environment configuration
setup_environment() {
    log_info "Setting up environment configuration..."
    
    if [ ! -f .env ]; then
        log_info "Creating .env file from template..."
        cp .env.example .env
        log_warning "Please edit .env file with your actual configuration before continuing"
        
        read -p "Edit .env file now? (y/n): " -n 1 -r
        echo
        if [[ $REPLY =~ ^[Yy]$ ]]; then
            ${EDITOR:-nano} .env
        fi
        
        log_warning "IMPORTANT: Review and update .env configuration before starting services"
        read -p "Continue with deployment? (y/n): " -n 1 -r
        echo
        if [[ ! $REPLY =~ ^[Yy]$ ]]; then
            log_info "Deployment cancelled. Please update .env and run again."
            exit 0
        fi
    else
        log_success ".env file already exists"
    fi
}

# Build custom exporters
build_exporters() {
    log_info "Building custom exporters..."
    
    cd exporters
    docker build -f Dockerfile.financial -t financial-exporter .
    docker build -f Dockerfile.blockchain -t blockchain-exporter .
    cd ..
    
    log_success "Custom exporters built successfully"
}

# Start monitoring services
start_services() {
    log_info "Starting monitoring stack..."
    
    # Pull latest images
    docker-compose pull
    
    # Start core services first
    log_info "Starting core infrastructure services..."
    docker-compose up -d postgres redis elasticsearch
    
    # Wait for core services to be ready
    log_info "Waiting for core services to be ready..."
    sleep 30
    
    # Start monitoring services
    log_info "Starting monitoring services..."
    docker-compose up -d prometheus alertmanager grafana
    
    # Start exporters
    log_info "Starting custom exporters..."
    docker-compose up -d financial-exporter blockchain-exporter
    
    # Start infrastructure monitoring
    log_info "Starting infrastructure monitoring..."
    docker-compose up -d node-exporter redis-exporter postgres-exporter blackbox-exporter
    
    # Start tracing and logging
    log_info "Starting tracing and logging services..."
    docker-compose up -d jaeger-collector jaeger-query logstash kibana
    
    # Start security monitoring
    log_info "Starting security monitoring..."
    docker-compose up -d security-dashboard
    
    # Start compliance monitoring
    log_info "Starting compliance monitoring..."
    docker-compose up -d compliance-dashboard
    
    # Start application services
    log_info "Starting application services..."
    docker-compose up -d api-gateway account-service transaction-service
    
    log_success "All services started"
}

# Verify deployment
verify_deployment() {
    log_info "Verifying deployment..."
    
    sleep 30  # Wait for services to fully start
    
    # Check service status
    log_info "Checking service status..."
    docker-compose ps
    
    # Test endpoints
    log_info "Testing endpoints..."
    
    endpoints=(
        "http://localhost:9090/-/healthy:Prometheus"
        "http://localhost:9093/-/healthy:AlertManager"
        "http://localhost:3000/api/health:Grafana"
        "http://localhost:9200/_cluster/health:Elasticsearch"
        "http://localhost:5601/api/status:Kibana"
        "http://localhost:16686:Jaeger"
    )
    
    for endpoint in "${endpoints[@]}"; do
        IFS=':' read -r url service <<< "$endpoint"
        if curl -sf "$url" > /dev/null 2>&1; then
            log_success "$service is accessible"
        else
            log_warning "$service may not be ready yet"
        fi
    done
    
    log_success "Deployment verification completed"
}

# Display access information
display_access_info() {
    log_info "Monitoring Stack Deployment Complete!"
    echo
    echo "======================================"
    echo "Access URLs:"
    echo "======================================"
    echo "Grafana (Main Dashboard):         http://localhost:3000"
    echo "Prometheus (Metrics):             http://localhost:9090"
    echo "AlertManager (Alerts):            http://localhost:9093"
    echo "Kibana (Log Analysis):            http://localhost:5601"
    echo "Jaeger (Distributed Tracing):     http://localhost:16686"
    echo "Security Dashboard:               http://localhost:3001"
    echo "Compliance Dashboard:             http://localhost:3002"
    echo
    echo "======================================"
    echo "Default Credentials:"
    echo "======================================"
    echo "Grafana: admin / admin123"
    echo
    echo "======================================"
    echo "Useful Commands:"
    echo "======================================"
    echo "View logs:          docker-compose logs -f [service]"
    echo "Stop services:      docker-compose down"
    echo "Restart service:    docker-compose restart [service]"
    echo "Scale service:      docker-compose up -d --scale [service]=[count]"
    echo
    echo "======================================"
    echo "Next Steps:"
    echo "======================================"
    echo "1. Review and update Grafana dashboards"
    echo "2. Configure alert notifications in AlertManager"
    echo "3. Set up log shipping from your applications"
    echo "4. Configure application metrics exporters"
    echo "5. Review and adjust alert thresholds"
    echo
    log_success "Deployment completed successfully!"
}

# Main execution
main() {
    echo "======================================"
    echo "Monitoring Stack Deployment"
    echo "======================================"
    echo
    
    check_prerequisites
    create_directories
    setup_environment
    build_exporters
    start_services
    verify_deployment
    display_access_info
}

# Run main function
main "$@"
