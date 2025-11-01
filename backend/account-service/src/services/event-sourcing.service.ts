import { EventEmitter } from 'events';
import { redis } from '../database/redis';
import { logger } from '../database/logger';
import { DomainEvent, Snapshot } from '../types';
import { v4 as uuidv4 } from 'uuid';

/**
 * Event Sourcing Service for implementing CQRS and audit trails
 * Provides event store and snapshot mechanisms for rebuilding aggregate state
 */
export class EventSourcingService extends EventEmitter {
  private eventPrefix = 'event:';
  private snapshotPrefix = 'snapshot:';
  private aggregatePrefix = 'aggregate:';

  constructor() {
    super();
    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    // Handle database connection events if needed
    this.on('error', (error) => {
      logger.error('Event sourcing service error', {
        error: error.message
      });
    });
  }

  /**
   * Save an event to the event store
   */
  async saveEvent(event: Omit<DomainEvent, 'id' | 'timestamp'>): Promise<DomainEvent> {
    const eventToSave: DomainEvent = {
      id: uuidv4(),
      timestamp: new Date(),
      ...event
    };

    try {
      // Save to Redis event stream
      const eventKey = `${this.eventPrefix}${eventToSave.aggregateId}:${eventToSave.version}`;
      const eventData = JSON.stringify(eventToSave);
      await redis.set(eventKey, eventData);

      // Add to aggregate event stream
      const aggregateKey = `${this.aggregatePrefix}${eventToSave.aggregateId}`;
      await redis.lpush(aggregateKey, eventToSave.id);

      // Set TTL for event retention
      await redis.expire(eventKey, config.eventSourcing.retentionDays * 24 * 60 * 60);
      
      // Emit event for real-time processing
      this.emit('event-saved', eventToSave);
      
      logger.debug('Event saved to store', {
        aggregateId: eventToSave.aggregateId,
        eventType: eventToSave.eventType,
        version: eventToSave.version
      });

      return eventToSave;
    } catch (error) {
      logger.error('Failed to save event', {
        eventType: eventToSave.eventType,
        aggregateId: eventToSave.aggregateId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get all events for an aggregate
   */
  async getEvents(aggregateId: string, fromVersion?: number): Promise<DomainEvent[]> {
    try {
      const aggregateKey = `${this.aggregatePrefix}${aggregateId}`;
      const eventIds = await redis.lrange(aggregateKey, 0, -1);
      
      if (!eventIds || eventIds.length === 0) {
        return [];
      }

      const events: DomainEvent[] = [];
      
      for (const eventId of eventIds) {
        const eventKey = `${this.eventPrefix}${aggregateId}:*`;
        // Note: In a production system, you'd need a more efficient way to map event IDs to keys
        // This is a simplified version for demonstration
        
        // Get all events and filter
        const allEventKeys = await redis.client.keys(`${this.eventPrefix}${aggregateId}:*`);
        
        for (const key of allEventKeys) {
          const eventData = await redis.get(key);
          if (eventData) {
            const event = JSON.parse(eventData) as DomainEvent;
            
            // Filter by version if specified
            if (!fromVersion || event.version >= fromVersion) {
              events.push(event);
            }
          }
        }
      }

      // Sort by version
      events.sort((a, b) => a.version - b.version);
      
      logger.debug('Retrieved events for aggregate', {
        aggregateId,
        eventCount: events.length,
        fromVersion
      });

      return events;
    } catch (error) {
      logger.error('Failed to get events', {
        aggregateId,
        fromVersion,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get events by type
   */
  async getEventsByType(eventType: string, limit?: number): Promise<DomainEvent[]> {
    try {
      // This would need a more sophisticated indexing system in production
      const allEventKeys = await redis.client.keys(`${this.eventPrefix}*`);
      const events: DomainEvent[] = [];

      for (const key of allEventKeys) {
        try {
          const eventData = await redis.get(key);
          if (eventData) {
            const event = JSON.parse(eventData) as DomainEvent;
            if (event.eventType === eventType) {
              events.push(event);
            }
          }
        } catch (parseError) {
          logger.warn('Failed to parse event data', {
            key,
            error: parseError instanceof Error ? parseError.message : 'Unknown error'
          });
        }
      }

      // Sort by timestamp (newest first) and apply limit
      events.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
      
      if (limit) {
        events.splice(limit);
      }

      logger.debug('Retrieved events by type', {
        eventType,
        eventCount: events.length,
        limit
      });

      return events;
    } catch (error) {
      logger.error('Failed to get events by type', {
        eventType,
        limit,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get the next version number for an aggregate
   */
  private async getNextVersion(aggregateId: string): Promise<number> {
    try {
      const events = await this.getEvents(aggregateId);
      if (events.length === 0) {
        return 1;
      }
      return Math.max(...events.map(e => e.version)) + 1;
    } catch (error) {
      return 1; // Default to version 1 if error
    }
  }

  /**
   * Save a snapshot of aggregate state
   */
  async saveSnapshot(snapshot: Omit<Snapshot, 'id' | 'timestamp'>): Promise<Snapshot> {
    const snapshotToSave: Snapshot = {
      id: uuidv4(),
      timestamp: new Date(),
      ...snapshot
    };

    try {
      const snapshotKey = `${this.snapshotPrefix}${snapshotToSave.aggregateId}`;
      const snapshotData = JSON.stringify(snapshotToSave);
      
      await redis.set(snapshotKey, snapshotData);
      
      // Set TTL for snapshot retention
      await redis.expire(snapshotKey, config.eventSourcing.retentionDays * 24 * 60 * 60);
      
      logger.debug('Snapshot saved', {
        aggregateId: snapshotToSave.aggregateId,
        version: snapshotToSave.version
      });

      return snapshotToSave;
    } catch (error) {
      logger.error('Failed to save snapshot', {
        aggregateId: snapshotToSave.aggregateId,
        version: snapshotToSave.version,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get the latest snapshot for an aggregate
   */
  async getSnapshot(aggregateId: string): Promise<Snapshot | null> {
    try {
      const snapshotKey = `${this.snapshotPrefix}${aggregateId}`;
      const snapshotData = await redis.get(snapshotKey);
      
      if (!snapshotData) {
        logger.debug('No snapshot found for aggregate', { aggregateId });
        return null;
      }

      const snapshot = JSON.parse(snapshotData) as Snapshot;
      
      logger.debug('Retrieved snapshot', {
        aggregateId,
        version: snapshot.version,
        timestamp: snapshot.timestamp
      });

      return snapshot;
    } catch (error) {
      logger.error('Failed to get snapshot', {
        aggregateId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Rebuild aggregate state from events
   */
  async rebuildAggregate(
    aggregateId: string,
    initialState: any,
    applyEvent: (state: any, event: DomainEvent) => any
  ): Promise<{ state: any; version: number; hasSnapshot: boolean }> {
    try {
      // Try to get latest snapshot first
      let snapshot = await this.getSnapshot(aggregateId);
      let state = snapshot?.data || initialState;
      let version = snapshot?.version || 0;

      // If we have a snapshot, get events after snapshot version
      const fromVersion = version + 1;
      const events = await this.getEvents(aggregateId, fromVersion);

      // Apply events to state
      for (const event of events) {
        state = applyEvent(state, event);
        version = event.version;
      }

      logger.info('Aggregate rebuilt from events', {
        aggregateId,
        eventCount: events.length,
        finalVersion: version,
        hasSnapshot: !!snapshot
      });

      return { state, version, hasSnapshot: !!snapshot };
    } catch (error) {
      logger.error('Failed to rebuild aggregate', {
        aggregateId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Create an event with automatic version assignment
   */
  async createEvent(
    aggregateId: string,
    aggregateType: string,
    eventType: string,
    data: any,
    userId?: string,
    metadata?: any
  ): Promise<DomainEvent> {
    const version = await this.getNextVersion(aggregateId);

    return this.saveEvent({
      aggregateId,
      aggregateType,
      eventType,
      version,
      data,
      userId,
      metadata
    });
  }

  /**
   * Check if an aggregate has events
   */
  async aggregateExists(aggregateId: string): Promise<boolean> {
    try {
      const events = await this.getEvents(aggregateId);
      return events.length > 0;
    } catch (error) {
      return false;
    }
  }

  /**
   * Get aggregate statistics
   */
  async getAggregateStats(aggregateId: string): Promise<{
    eventCount: number;
    latestVersion: number;
    firstEventAt?: Date;
    lastEventAt?: Date;
  }> {
    try {
      const events = await this.getEvents(aggregateId);
      
      if (events.length === 0) {
        return {
          eventCount: 0,
          latestVersion: 0
        };
      }

      return {
        eventCount: events.length,
        latestVersion: Math.max(...events.map(e => e.version)),
        firstEventAt: events[0].timestamp,
        lastEventAt: events[events.length - 1].timestamp
      };
    } catch (error) {
      logger.error('Failed to get aggregate stats', {
        aggregateId,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Get all unique aggregate types
   */
  async getAggregateTypes(): Promise<string[]> {
    try {
      const allEventKeys = await redis.client.keys(`${this.eventPrefix}*`);
      const types = new Set<string>();

      for (const key of allEventKeys) {
        const eventData = await redis.get(key);
        if (eventData) {
          const event = JSON.parse(eventData) as DomainEvent;
          types.add(event.aggregateType);
        }
      }

      return Array.from(types);
    } catch (error) {
      logger.error('Failed to get aggregate types', {
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Clean up old events (for maintenance)
   */
  async cleanupOldEvents(retentionDays: number = config.eventSourcing.retentionDays): Promise<number> {
    try {
      const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
      const allEventKeys = await redis.client.keys(`${this.eventPrefix}*`);
      let deletedCount = 0;

      for (const key of allEventKeys) {
        try {
          const eventData = await redis.get(key);
          if (eventData) {
            const event = JSON.parse(eventData) as DomainEvent;
            if (event.timestamp < cutoffDate) {
              await redis.del(key);
              deletedCount++;
            }
          }
        } catch (parseError) {
          logger.warn('Failed to parse event during cleanup', {
            key,
            error: parseError instanceof Error ? parseError.message : 'Unknown error'
          });
        }
      }

      logger.info('Event cleanup completed', {
        deletedCount,
        retentionDays
      });

      return deletedCount;
    } catch (error) {
      logger.error('Failed to cleanup old events', {
        retentionDays,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }

  /**
   * Export events for analysis or backup
   */
  async exportEvents(
    aggregateType?: string,
    fromDate?: Date,
    toDate?: Date
  ): Promise<DomainEvent[]> {
    try {
      const allEventKeys = await redis.client.keys(`${this.eventPrefix}*`);
      const events: DomainEvent[] = [];

      for (const key of allEventKeys) {
        try {
          const eventData = await redis.get(key);
          if (eventData) {
            const event = JSON.parse(eventData) as DomainEvent;

            // Apply filters
            if (aggregateType && event.aggregateType !== aggregateType) {
              continue;
            }

            if (fromDate && event.timestamp < fromDate) {
              continue;
            }

            if (toDate && event.timestamp > toDate) {
              continue;
            }

            events.push(event);
          }
        } catch (parseError) {
          logger.warn('Failed to parse event during export', {
            key,
            error: parseError instanceof Error ? parseError.message : 'Unknown error'
          });
        }
      }

      // Sort by timestamp
      events.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

      logger.info('Events exported', {
        eventCount: events.length,
        aggregateType,
        fromDate,
        toDate
      });

      return events;
    } catch (error) {
      logger.error('Failed to export events', {
        aggregateType,
        fromDate,
        toDate,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
      throw error;
    }
  }
}

// Singleton instance
export const eventStore = new EventSourcingService();
