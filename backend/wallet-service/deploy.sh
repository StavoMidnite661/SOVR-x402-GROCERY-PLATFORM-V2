#!/bin/bash

# Wallet Management Service Deployment Script
# Supports development, staging, and production environments

set -e

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_NAME="wallet-service"
DOCKER_IMAGE="wallet-service"
ENVIRONMENTS=("development" "staging" "production")

# Default values
ENVIRONMENT="development"
BUILD_IMAGE=true
PUSH_IMAGE=false
DEPLOY_STACK=true
SKIP_TESTS=false
VERBOSE=false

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

# Usage information
usage() {
    cat << EOF
Wallet Management Service Deployment Script

Usage: $0 [OPTIONS]

Options:
    -e, --environment ENV    Target environment (development|staging|production)
    -b, --build             Build Docker image (default: true)
    -p, --push              Push image to registry (default: false)
    -s, --stack             Deploy Docker stack (default: true)
    -t, --skip-tests        Skip running tests (default: false)
    -v, --verbose           Verbose output
    -h, --help              Show this help message

Examples:
    $0 --environment development --skip-tests
    $0 --environment staging --build --push
    $0 --environment production --build --push --stack

Environment Variables:
    DOCKER_REGISTRY          Docker registry URL
    AWS_REGION              AWS region for deployment
    DEPLOYMENT_TARGET       Target deployment platform (docker|kubernetes|ecs)

EOF
}

# Parse command line arguments
parse_args() {
    while [[ $# -gt 0 ]]; do
        case $1 in
            -e|--environment)
                ENVIRONMENT="$2"
                shift 2
                ;;
            -b|--build)
                BUILD_IMAGE=true
                shift
                ;;
            -p|--push)
                PUSH_IMAGE=true
                shift
                ;;
            -s|--stack)
                DEPLOY_STACK=true
                shift
                ;;
            -t|--skip-tests)
                SKIP_TESTS=true
                shift
                ;;
            -v|--verbose)
                VERBOSE=true
                shift
                ;;
            -h|--help)
                usage
                exit 0
                ;;
            *)
                log_error "Unknown option: $1"
                usage
                exit 1
                ;;
        esac
    done
}

# Validate environment
validate_environment() {
    if [[ ! " ${ENVIRONMENTS[@]} " =~ " ${ENVIRONMENT} " ]]; then
        log_error "Invalid environment: ${ENVIRONMENT}"
        log_error "Valid environments: ${ENVIRONMENTS[*]}"
        exit 1
    fi
    
    log_info "Target environment: ${ENVIRONMENT}"
}

# Check prerequisites
check_prerequisites() {
    log_info "Checking prerequisites..."
    
    # Check Docker
    if ! command -v docker &> /dev/null; then
        log_error "Docker is not installed"
        exit 1
    fi
    
    # Check Docker Compose
    if ! command -v docker-compose &> /dev/null && ! docker compose version &> /dev/null; then
        log_error "Docker Compose is not installed"
        exit 1
    fi
    
    # Check Node.js and npm
    if ! command -v node &> /dev/null; then
        log_error "Node.js is not installed"
        exit 1
    fi
    
    if ! command -v npm &> /dev/null; then
        log_error "npm is not installed"
        exit 1
    fi
    
    log_success "All prerequisites satisfied"
}

# Install dependencies
install_dependencies() {
    log_info "Installing dependencies..."
    
    if [[ "${VERBOSE}" == "true" ]]; then
        npm ci
    else
        npm ci --silent
    fi
    
    log_success "Dependencies installed"
}

# Run tests
run_tests() {
    if [[ "${SKIP_TESTS}" == "true" ]]; then
        log_warning "Skipping tests as requested"
        return
    fi
    
    log_info "Running tests..."
    
    # Install test dependencies
    npm ci --only=dev
    
    # Run linting
    if [[ "${VERBOSE}" == "true" ]]; then
        npm run lint
    else
        npm run lint --silent || log_warning "Linting failed"
    fi
    
    # Run unit tests
    if [[ "${VERBOSE}" == "true" ]]; then
        npm test
    else
        npm test --silent || {
            log_error "Tests failed"
            exit 1
        }
    fi
    
    log_success "All tests passed"
}

# Build Docker image
build_image() {
    if [[ "${BUILD_IMAGE}" != "true" ]]; then
        return
    fi
    
    log_info "Building Docker image..."
    
    local image_tag="${DOCKER_IMAGE}:${ENVIRONMENT}"
    
    if [[ -n "${DOCKER_REGISTRY}" ]]; then
        image_tag="${DOCKER_REGISTRY}/${image_tag}"
    fi
    
    if [[ "${VERBOSE}" == "true" ]]; then
        docker build -t "${image_tag}" .
    else
        docker build -t "${image_tag}" . > /dev/null 2>&1
    fi
    
    # Tag as latest
    local latest_tag="${DOCKER_IMAGE}:latest"
    if [[ -n "${DOCKER_REGISTRY}" ]]; then
        latest_tag="${DOCKER_REGISTRY}/${latest_tag}"
    fi
    docker tag "${image_tag}" "${latest_tag}"
    
    log_success "Docker image built: ${image_tag}"
}

# Push Docker image
push_image() {
    if [[ "${PUSH_IMAGE}" != "true" ]]; then
        return
    fi
    
    if [[ -z "${DOCKER_REGISTRY}" ]]; then
        log_warning "DOCKER_REGISTRY not set, skipping push"
        return
    fi
    
    log_info "Pushing Docker image to registry..."
    
    local image_tag="${DOCKER_IMAGE}:${ENVIRONMENT}"
    image_tag="${DOCKER_REGISTRY}/${image_tag}"
    
    if [[ "${VERBOSE}" == "true" ]]; then
        docker push "${image_tag}"
        docker push "${DOCKER_REGISTRY}/${DOCKER_IMAGE}:latest"
    else
        docker push "${image_tag}" > /dev/null 2>&1
        docker push "${DOCKER_REGISTRY}/${DOCKER_IMAGE}:latest" > /dev/null 2>&1
    fi
    
    log_success "Docker image pushed to registry"
}

# Setup environment configuration
setup_environment() {
    log_info "Setting up environment configuration..."
    
    local env_file=".env.${ENVIRONMENT}"
    
    if [[ ! -f "${env_file}" ]]; then
        log_info "Creating environment file: ${env_file}"
        cp .env.example "${env_file}"
        
        # Update environment-specific settings
        case "${ENVIRONMENT}" in
            development)
                sed -i.bak 's/NODE_ENV=production/NODE_ENV=development/' "${env_file}"
                sed -i.bak 's/LOG_LEVEL=info/LOG_LEVEL=debug/' "${env_file}"
                ;;
            staging)
                sed -i.bak 's/NODE_ENV=production/NODE_ENV=staging/' "${env_file}"
                sed -i.bak 's/LOG_LEVEL=info/LOG_LEVEL=debug/' "${env_file}"
                ;;
            production)
                sed -i.bak 's/LOG_LEVEL=debug/LOG_LEVEL=warn/' "${env_file}"
                ;;
        esac
        rm -f "${env_file}.bak"
    else
        log_info "Using existing environment file: ${env_file}"
    fi
    
    log_success "Environment configuration ready"
}

# Deploy Docker stack
deploy_stack() {
    if [[ "${DEPLOY_STACK}" != "true" ]]; then
        return
    fi
    
    log_info "Deploying Docker stack for ${ENVIRONMENT} environment..."
    
    # Stop existing containers
    docker-compose down --remove-orphans
    
    # Build and start services
    if [[ "${VERBOSE}" == "true" ]]; then
        docker-compose up --build -d
    else
        docker-compose up --build -d > /dev/null 2>&1
    fi
    
    # Wait for services to be healthy
    log_info "Waiting for services to be healthy..."
    sleep 30
    
    # Check service health
    check_service_health
    
    log_success "Docker stack deployed successfully"
}

# Check service health
check_service_health() {
    log_info "Checking service health..."
    
    local max_attempts=30
    local attempt=1
    
    while [[ $attempt -le $max_attempts ]]; do
        if curl -s -f http://localhost:3000/health > /dev/null 2>&1; then
            log_success "Service is healthy"
            return 0
        fi
        
        log_info "Health check attempt ${attempt}/${max_attempts}..."
        sleep 10
        ((attempt++))
    done
    
    log_error "Service health check failed after ${max_attempts} attempts"
    return 1
}

# Initialize database
init_database() {
    log_info "Initializing database..."
    
    # Wait for database to be ready
    sleep 10
    
    # Run database initialization
    if [[ "${VERBOSE}" == "true" ]]; then
        npm run db:init
    else
        npm run db:init > /dev/null 2>&1
    fi
    
    log_success "Database initialized"
}

# Setup monitoring
setup_monitoring() {
    if [[ "${ENVIRONMENT}" != "production" ]]; then
        return
    fi
    
    log_info "Setting up monitoring..."
    
    # Start monitoring stack
    if [[ "${VERBOSE}" == "true" ]]; then
        docker-compose --profile monitoring up -d
    else
        docker-compose --profile monitoring up -d > /dev/null 2>&1
    fi
    
    log_success "Monitoring setup complete"
}

# Cleanup
cleanup() {
    log_info "Cleaning up..."
    
    # Remove dangling images
    docker image prune -f > /dev/null 2>&1 || true
    
    # Remove unused volumes (be careful with this in production)
    if [[ "${ENVIRONMENT}" != "production" ]]; then
        docker volume prune -f > /dev/null 2>&1 || true
    fi
    
    log_success "Cleanup complete"
}

# Print deployment summary
print_summary() {
    echo
    echo "=================================="
    echo "   Deployment Summary"
    echo "=================================="
    echo "Environment:     ${ENVIRONMENT}"
    echo "Build Image:     ${BUILD_IMAGE}"
    echo "Push Image:      ${PUSH_IMAGE}"
    echo "Deploy Stack:    ${DEPLOY_STACK}"
    echo "Skip Tests:      ${SKIP_TESTS}"
    echo "=================================="
    echo
    
    if [[ "${DEPLOY_STACK}" == "true" ]]; then
        echo "Service URLs:"
        echo "  Wallet Service: http://localhost:3000"
        echo "  Health Check:   http://localhost:3000/health"
        echo
        
        if [[ "${ENVIRONMENT}" == "production" ]]; then
            echo "Monitoring (if enabled):"
            echo "  Prometheus:     http://localhost:9090"
            echo "  Grafana:        http://localhost:3001"
            echo "  Kibana:         http://localhost:5601"
            echo "  Jaeger:         http://localhost:16686"
        fi
    fi
    echo
}

# Main deployment function
main() {
    log_info "Starting deployment for ${ENVIRONMENT} environment..."
    
    validate_environment
    check_prerequisites
    install_dependencies
    run_tests
    build_image
    push_image
    setup_environment
    deploy_stack
    init_database
    setup_monitoring
    cleanup
    print_summary
    
    log_success "Deployment completed successfully!"
}

# Trap errors
trap 'log_error "Deployment failed!"; exit 1' ERR

# Run main function
parse_args "$@"
main