import { ServiceInstance, LoadBalancerStrategy } from '@/types';
import { Logger } from '@/utils/logger';
import axios from 'axios';

export class LoadBalancerService {
  private services: Map<string, ServiceInstance[]> = new Map();
  private strategies: Map<string, LoadBalancerStrategy> = new Map();
  private healthCheckInterval: NodeJS.Timeout | null = null;

  constructor() {
    this.registerDefaultStrategies();
    this.startHealthChecks();
  }

  /**
   * Register default load balancing strategies
   */
  private registerDefaultStrategies(): void {
    this.strategies.set('round-robin', new RoundRobinStrategy());
    this.strategies.set('least-connections', new LeastConnectionsStrategy());
    this.strategies.set('ip-hash', new IPHashStrategy());
  }

  /**
   * Register a service with multiple instances
   */
  registerService(serviceName: string, instances: Omit<ServiceInstance, 'health' | 'lastHealthCheck'>[]): void {
    const serviceInstances: ServiceInstance[] = instances.map(instance => ({
      ...instance,
      health: 'unknown',
      lastHealthCheck: new Date(),
    }));

    this.services.set(serviceName, serviceInstances);
    
    Logger.info('Service registered with load balancer', {
      service: serviceName,
      instances: serviceInstances.length,
      instances_list: serviceInstances.map(i => ({ id: i.id, host: i.host, port: i.port })),
    });
  }

  /**
   * Get healthy service instances
   */
  getHealthyInstances(serviceName: string): ServiceInstance[] {
    const instances = this.services.get(serviceName) || [];
    return instances.filter(instance => instance.health === 'healthy');
  }

  /**
   * Select instance using load balancing strategy
   */
  selectInstance(serviceName: string): ServiceInstance | null {
    const instances = this.getHealthyInstances(serviceName);
    if (instances.length === 0) {
      Logger.warn('No healthy instances available', { service: serviceName });
      return null;
    }

    const strategy = this.strategies.get('round-robin'); // Default strategy
    if (!strategy) {
      Logger.error('No load balancing strategy found', { service: serviceName });
      return instances[0]; // Fallback to first instance
    }

    const selectedInstance = strategy.selectInstance(instances);
    
    if (selectedInstance) {
      Logger.debug('Instance selected', {
        service: serviceName,
        instanceId: selectedInstance.id,
        host: selectedInstance.host,
        port: selectedInstance.port,
        strategy: 'round-robin',
      });
    }

    return selectedInstance;
  }

  /**
   * Update service instance health
   */
  updateInstanceHealth(serviceName: string, instanceId: string, health: 'healthy' | 'unhealthy'): void {
    const instances = this.services.get(serviceName) || [];
    const instance = instances.find(i => i.id === instanceId);

    if (instance) {
      const previousHealth = instance.health;
      instance.health = health;
      instance.lastHealthCheck = new Date();

      // Update strategy if needed
      for (const [strategyName, strategy] of this.strategies) {
        strategy.updateHealth(instanceId, health);
      }

      Logger.info('Instance health updated', {
        service: serviceName,
        instanceId,
        previousHealth,
        newHealth: health,
      });
    }
  }

  /**
   * Add new instance to service
   */
  addInstance(serviceName: string, instance: Omit<ServiceInstance, 'health' | 'lastHealthCheck'>): void {
    const instances = this.services.get(serviceName) || [];
    const newInstance: ServiceInstance = {
      ...instance,
      health: 'unknown',
      lastHealthCheck: new Date(),
    };

    instances.push(newInstance);
    this.services.set(serviceName, instances);

    Logger.info('Instance added to service', {
      service: serviceName,
      instanceId: instance.id,
      host: instance.host,
      port: instance.port,
    });
  }

  /**
   * Remove instance from service
   */
  removeInstance(serviceName: string, instanceId: string): boolean {
    const instances = this.services.get(serviceName) || [];
    const index = instances.findIndex(i => i.id === instanceId);

    if (index !== -1) {
      const removedInstance = instances.splice(index, 1)[0];
      this.services.set(serviceName, instances);

      Logger.info('Instance removed from service', {
        service: serviceName,
        instanceId,
        host: removedInstance.host,
        port: removedInstance.port,
      });

      return true;
    }

    return false;
  }

  /**
   * Get load balancer statistics
   */
  getStats(): any {
    const stats: any = {
      services: {},
      strategies: Array.from(this.strategies.keys()),
    };

    for (const [serviceName, instances] of this.services) {
      const healthyCount = instances.filter(i => i.health === 'healthy').length;
      const unhealthyCount = instances.filter(i => i.health === 'unhealthy').length;
      const unknownCount = instances.filter(i => i.health === 'unknown').length;

      stats.services[serviceName] = {
        totalInstances: instances.length,
        healthyInstances: healthyCount,
        unhealthyInstances: unhealthyCount,
        unknownInstances: unknownCount,
        instances: instances.map(i => ({
          id: i.id,
          host: i.host,
          port: i.port,
          health: i.health,
          weight: i.weight,
          lastHealthCheck: i.lastHealthCheck,
        })),
      };
    }

    return stats;
  }

  /**
   * Start health check monitoring
   */
  private startHealthChecks(): void {
    this.healthCheckInterval = setInterval(async () => {
      await this.performHealthChecks();
    }, 30000); // Check every 30 seconds
  }

  /**
   * Perform health checks on all instances
   */
  private async performHealthChecks(): Promise<void> {
    for (const [serviceName, instances] of this.services) {
      for (const instance of instances) {
        try {
          const isHealthy = await this.checkInstanceHealth(instance);
          this.updateInstanceHealth(serviceName, instance.id, isHealthy ? 'healthy' : 'unhealthy');
        } catch (error) {
          Logger.error('Health check failed', error as Error, {
            service: serviceName,
            instanceId: instance.id,
            host: instance.host,
            port: instance.port,
          });
          this.updateInstanceHealth(serviceName, instance.id, 'unhealthy');
        }
      }
    }
  }

  /**
   * Check health of a specific instance
   */
  private async checkInstanceHealth(instance: ServiceInstance): Promise<boolean> {
    try {
      const healthCheckUrl = `http://${instance.host}:${instance.port}/health`;
      
      const response = await axios.get(healthCheckUrl, {
        timeout: 5000,
        headers: {
          'User-Agent': 'SOVR-API-Gateway/1.0',
        },
      });

      return response.status === 200 && response.data.status === 'healthy';
    } catch (error) {
      return false;
    }
  }

  /**
   * Stop health check monitoring
   */
  stopHealthChecks(): void {
    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = null;
      Logger.info('Health check monitoring stopped');
    }
  }

  /**
   * Close load balancer service
   */
  close(): void {
    this.stopHealthChecks();
    Logger.info('Load balancer service closed');
  }
}

// Round Robin Load Balancing Strategy
export class RoundRobinStrategy implements LoadBalancerStrategy {
  private currentIndex = 0;

  selectInstance(instances: ServiceInstance[]): ServiceInstance | null {
    if (instances.length === 0) return null;

    const selected = instances[this.currentIndex % instances.length];
    this.currentIndex = (this.currentIndex + 1) % instances.length;
    return selected;
  }

  updateHealth(instanceId: string, health: 'healthy' | 'unhealthy'): void {
    // No state to update for round robin
  }
}

// Least Connections Load Balancing Strategy
export class LeastConnectionsStrategy implements LoadBalancerStrategy {
  private connectionCounts: Map<string, number> = new Map();

  selectInstance(instances: ServiceInstance[]): ServiceInstance | null {
    if (instances.length === 0) return null;

    let selectedInstance = instances[0];
    let minConnections = this.getConnectionCount(selectedInstance.id);

    for (let i = 1; i < instances.length; i++) {
      const connections = this.getConnectionCount(instances[i].id);
      if (connections < minConnections) {
        selectedInstance = instances[i];
        minConnections = connections;
      }
    }

    // Increment connection count for selected instance
    this.incrementConnectionCount(selectedInstance.id);

    return selectedInstance;
  }

  updateHealth(instanceId: string, health: 'healthy' | 'unhealthy'): void {
    if (health === 'unhealthy') {
      // Reset connection count when instance becomes unhealthy
      this.connectionCounts.delete(instanceId);
    }
  }

  private getConnectionCount(instanceId: string): number {
    return this.connectionCounts.get(instanceId) || 0;
  }

  private incrementConnectionCount(instanceId: string): void {
    const current = this.getConnectionCount(instanceId);
    this.connectionCounts.set(instanceId, current + 1);
  }

  decrementConnectionCount(instanceId: string): void {
    const current = this.getConnectionCount(instanceId);
    if (current > 0) {
      this.connectionCounts.set(instanceId, current - 1);
    }
  }
}

// IP Hash Load Balancing Strategy
export class IPHashStrategy implements LoadBalancerStrategy {
  selectInstance(instances: ServiceInstance[]): ServiceInstance | null {
    if (instances.length === 0) return null;

    // In a real implementation, you would hash the client IP
    // For now, we'll use a simple hash of the current time
    const hash = this.hashString(Date.now().toString());
    const selectedIndex = hash % instances.length;
    return instances[selectedIndex];
  }

  updateHealth(instanceId: string, health: 'healthy' | 'unhealthy'): void {
    // No state to update for IP hash
  }

  private hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash);
  }
}

export default LoadBalancerService;
