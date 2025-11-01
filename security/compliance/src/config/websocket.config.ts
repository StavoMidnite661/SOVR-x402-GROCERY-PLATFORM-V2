export interface WebSocketConfig {
  port: number;
  path: string;
  cors: {
    origin: string | string[];
    credentials: boolean;
  };
  heartbeatInterval: number;
  maxConnections: number;
  rooms: string[];
}

export const websocketConfig: WebSocketConfig = {
  port: parseInt(process.env.WS_PORT || '3001'),
  path: '/compliance/ws',
  cors: {
    origin: process.env.WS_ORIGIN || 'http://localhost:3000',
    credentials: true,
  },
  heartbeatInterval: 30000, // 30 seconds
  maxConnections: 1000,
  rooms: [
    'compliance-status',
    'risk-updates',
    'audit-events',
    'regulatory-alerts',
    'dashboard-metrics',
    'workflow-notifications'
  ],
};

export interface RoomConfig {
  name: string;
  description: string;
  permissions: string[];
  maxSubscribers: number;
}

export const ROOM_CONFIGS: Record<string, RoomConfig> = {
  'compliance-status': {
    name: 'Compliance Status Updates',
    description: 'Real-time compliance status and violations',
    permissions: ['read:compliance', 'subscribe:status'],
    maxSubscribers: 100,
  },
  'risk-updates': {
    name: 'Risk Assessment Updates',
    description: 'Real-time risk score changes and assessments',
    permissions: ['read:risk', 'subscribe:risk'],
    maxSubscribers: 50,
  },
  'audit-events': {
    name: 'Audit Trail Events',
    description: 'Real-time audit log events and integrity checks',
    permissions: ['read:audit', 'subscribe:audit'],
    maxSubscribers: 25,
  },
  'regulatory-alerts': {
    name: 'Regulatory Alerts',
    description: 'Regulatory changes and compliance alerts',
    permissions: ['read:alerts', 'subscribe:alerts'],
    maxSubscribers: 75,
  },
  'dashboard-metrics': {
    name: 'Dashboard Metrics',
    description: 'Real-time dashboard metrics and KPIs',
    permissions: ['read:dashboard', 'subscribe:dashboard'],
    maxSubscribers: 200,
  },
  'workflow-notifications': {
    name: 'Workflow Notifications',
    description: 'Workflow state changes and notifications',
    permissions: ['read:workflows', 'subscribe:workflows'],
    maxSubscribers: 50,
  },
};