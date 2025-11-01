#!/bin/bash

# SOVR Platform Kubernetes Deployment Script
# This script deploys the SOVR Financial Platform to Kubernetes

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
NAMESPACE_PREFIX="sovr"
HELM_CHART_PATH="./charts"
KUSTOMIZE_PATH="./overlays"

# Functions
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
    
    # Check kubectl
    if ! command -v kubectl &> /dev/null; then
        log_error "kubectl is not installed"
        exit 1
    fi
    
    # Check kustomize (optional)
    if command -v kustomize &> /dev/null; then
        log_success "kustomize found"
    else
        log_warning "kustomize not found, using kubectl apply -k if available"
    fi
    
    # Check helm (optional)
    if command -v helm &> /dev/null; then
        log_success "helm found"
    else
        log_warning "helm not found, using kubectl apply -k"
    fi
    
    # Check cluster connectivity
    if ! kubectl cluster-info &> /dev/null; then
        log_error "Cannot connect to Kubernetes cluster"
        exit 1
    fi
    
    log_success "Prerequisites check passed"
}

# Validate environment
validate_environment() {
    local env=$1
    
    if [[ ! "$env" =~ ^(dev|staging|prod)$ ]]; then
        log_error "Invalid environment: $env. Must be one of: dev, staging, prod"
        exit 1
    fi
    
    log_info "Validating environment: $env"
    
    case $env in
        dev)
            log_warning "Deploying to DEVELOPMENT environment"
            ;;
        staging)
            log_warning "Deploying to STAGING environment"
            ;;
        prod)
            log_warning "Deploying to PRODUCTION environment"
            read -p "Are you sure you want to deploy to PRODUCTION? (yes/no): " confirm
            if [[ $confirm != "yes" ]]; then
                log_info "Deployment cancelled"
                exit 0
            fi
            ;;
    esac
}

# Create namespaces
create_namespaces() {
    log_info "Creating namespaces..."
    
    kubectl apply -f namespaces/sovr.yaml
    
    log_success "Namespaces created"
}

# Deploy with kustomize
deploy_kustomize() {
    local env=$1
    
    log_info "Deploying with kustomize to $env environment..."
    
    # Apply the kustomization
    if kubectl apply -k "${KUSTOMIZE_PATH}/${env}/" 2>&1 | tee /tmp/deploy.log; then
        log_success "Kustomize deployment completed"
    else
        log_error "Kustomize deployment failed"
        cat /tmp/deploy.log
        exit 1
    fi
    
    # Wait for deployments
    log_info "Waiting for deployments to be ready..."
    
    local namespace="${NAMESPACE_PREFIX}-${env}"
    if [[ "$env" == "prod" ]]; then
        namespace="sovr"
    fi
    
    kubectl wait --for=condition=available --timeout=600s \
        deployment/api-gateway -n "${namespace}" || log_warning "API Gateway not ready"
    
    kubectl wait --for=condition=available --timeout=600s \
        deployment/account-service -n "${namespace}" || log_warning "Account Service not ready"
    
    kubectl wait --for=condition=available --timeout=600s \
        deployment/transaction-service -n "${namespace}" || log_warning "Transaction Service not ready"
    
    kubectl wait --for=condition=available --timeout=600s \
        deployment/wallet-service -n "${namespace}" || log_warning "Wallet Service not ready"
    
    kubectl wait --for=condition=available --timeout=600s \
        deployment/compliance-service -n "${namespace}" || log_warning "Compliance Service not ready"
}

# Deploy with helm
deploy_helm() {
    local env=$1
    
    log_info "Deploying with helm to $env environment..."
    
    # Set values file based on environment
    local values_file="${HELM_CHART_PATH}/values-${env}.yaml"
    if [[ ! -f "$values_file" ]]; then
        values_file="${HELM_CHART_PATH}/values.yaml"
        log_warning "Using default values file"
    fi
    
    # Install or upgrade
    helm upgrade --install sovr-platform "${HELM_CHART_PATH}" \
        --namespace "${NAMESPACE_PREFIX}" \
        --create-namespace \
        --values "$values_file" \
        --wait --timeout=10m
}

# Verify deployment
verify_deployment() {
    local env=$1
    
    log_info "Verifying deployment..."
    
    local namespace="${NAMESPACE_PREFIX}-${env}"
    if [[ "$env" == "prod" ]]; then
        namespace="sovr"
    fi
    
    # Check namespace
    if kubectl get namespace "${namespace}" &> /dev/null; then
        log_success "Namespace ${namespace} exists"
    else
        log_error "Namespace ${namespace} not found"
        exit 1
    fi
    
    # Check deployments
    log_info "Checking deployments..."
    
    local deployments=(
        "api-gateway"
        "account-service"
        "transaction-service"
        "wallet-service"
        "compliance-service"
        "postgres"
        "redis"
    )
    
    for deployment in "${deployments[@]}"; do
        if kubectl get deployment "${deployment}" -n "${namespace}" &> /dev/null; then
            local ready_replicas=$(kubectl get deployment "${deployment}" -n "${namespace}" -o jsonpath='{.status.readyReplicas}' 2>/dev/null || echo "0")
            local desired_replicas=$(kubectl get deployment "${deployment}" -n "${namespace}" -o jsonpath='{.spec.replicas}' 2>/dev/null || echo "0")
            
            if [[ "$ready_replicas" == "$desired_replicas" && "$ready_replicas" != "" ]]; then
                log_success "${deployment}: ${ready_replicas}/${desired_replicas} pods ready"
            else
                log_warning "${deployment}: ${ready_replicas}/${desired_replicas} pods ready"
            fi
        else
            log_error "${deployment} deployment not found"
        fi
    done
    
    # Check services
    log_info "Checking services..."
    kubectl get services -n "${namespace}" || log_error "Services not found"
    
    # Check ingress
    log_info "Checking ingress..."
    kubectl get ingress -n "${namespace}" || log_warning "Ingress not found"
    
    # Check HPA
    log_info "Checking HPA..."
    kubectl get hpa -n "${namespace}" || log_warning "HPA not found"
    
    # Check PVCs
    log_info "Checking PVCs..."
    kubectl get pvc -n "${namespace}" || log_warning "PVCs not found"
}

# Show status
show_status() {
    local env=$1
    
    log_info "Deployment status for ${env} environment:"
    
    local namespace="${NAMESPACE_PREFIX}-${env}"
    if [[ "$env" == "prod" ]]; then
        namespace="sovr"
    fi
    
    echo ""
    echo "=== Pods ==="
    kubectl get pods -n "${namespace}"
    
    echo ""
    echo "=== Services ==="
    kubectl get services -n "${namespace}"
    
    echo ""
    echo "=== HPA Status ==="
    kubectl get hpa -n "${namespace}" || echo "No HPA found"
    
    echo ""
    echo "=== Ingress ==="
    kubectl get ingress -n "${namespace}" || echo "No Ingress found"
}

# Cleanup function
cleanup() {
    log_info "Cleaning up..."
    
    local env=$1
    local namespace="${NAMESPACE_PREFIX}-${env}"
    if [[ "$env" == "prod" ]]; then
        namespace="sovr"
    fi
    
    log_warning "This will delete all resources in namespace ${namespace}"
    read -p "Are you sure? (yes/no): " confirm
    
    if [[ $confirm == "yes" ]]; then
        kubectl delete namespace "${namespace}" --ignore-not-found=true
        log_success "Cleanup completed"
    else
        log_info "Cleanup cancelled"
    fi
}

# Show usage
usage() {
    echo "Usage: $0 [OPTIONS] ENVIRONMENT"
    echo ""
    echo "Deploy SOVR Platform to Kubernetes"
    echo ""
    echo "ENVIRONMENT:"
    echo "  dev        Deploy to development environment"
    echo "  staging    Deploy to staging environment"
    echo "  prod       Deploy to production environment"
    echo ""
    echo "OPTIONS:"
    echo "  -h, --help         Show this help message"
    echo "  -v, --verbose      Enable verbose output"
    echo "  -f, --force        Force deployment without confirmation"
    echo "  --cleanup          Clean up environment instead of deploying"
    echo "  --status           Show deployment status"
    echo "  --helm             Use Helm instead of kustomize"
    echo ""
    echo "Examples:"
    echo "  $0 dev"
    echo "  $0 --helm staging"
    echo "  $0 --status prod"
    echo "  $0 --cleanup dev"
}

# Main function
main() {
    local env=""
    local use_helm=false
    local show_status_only=false
    local cleanup_mode=false
    local force=false
    local verbose=false
    
    # Parse arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                usage
                exit 0
                ;;
            -v|--verbose)
                verbose=true
                shift
                ;;
            -f|--force)
                force=true
                shift
                ;;
            --cleanup)
                cleanup_mode=true
                shift
                ;;
            --status)
                show_status_only=true
                shift
                ;;
            --helm)
                use_helm=true
                shift
                ;;
            dev|staging|prod)
                env="$1"
                shift
                ;;
            *)
                log_error "Unknown option: $1"
                usage
                exit 1
                ;;
        esac
    done
    
    # Validate environment
    if [[ -z "$env" && ! "$show_status_only" ]]; then
        log_error "Environment is required"
        usage
        exit 1
    fi
    
    # Check prerequisites
    check_prerequisites
    
    # Handle different modes
    if [[ "$show_status_only" == "true" ]]; then
        show_status "${env:-prod}"
        exit 0
    fi
    
    if [[ "$cleanup_mode" == "true" ]]; then
        cleanup "$env"
        exit 0
    fi
    
    # Validate environment and proceed
    validate_environment "$env"
    
    # Force mode skip confirmations
    if [[ "$force" == "false" && "$env" == "prod" ]]; then
        log_warning "Production deployment requires manual confirmation"
        read -p "Continue? (yes/no): " confirm
        if [[ $confirm != "yes" ]]; then
            log_info "Deployment cancelled"
            exit 0
        fi
    fi
    
    # Create namespaces
    create_namespaces
    
    # Deploy
    if [[ "$use_helm" == "true" ]]; then
        deploy_helm "$env"
    else
        deploy_kustomize "$env"
    fi
    
    # Verify deployment
    verify_deployment "$env"
    
    # Show final status
    show_status "$env"
    
    log_success "Deployment completed successfully!"
    
    echo ""
    log_info "Useful commands:"
    echo "  kubectl get pods -n ${NAMESPACE_PREFIX}-${env}"
    echo "  kubectl logs -f deployment/api-gateway -n ${NAMESPACE_PREFIX}-${env}"
    echo "  kubectl describe ingress sovr-ingress -n ${NAMESPACE_PREFIX}-${env}"
    echo "  ./deploy.sh --status ${env}"
    echo "  ./deploy.sh --cleanup ${env}"
}

# Run main function
main "$@"
