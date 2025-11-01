# Infrastructure Disaster Recovery Runbooks

**Document Version:** 1.0  
**Last Updated:** 2025-10-30  
**Owner:** Infrastructure Team  
**Review Frequency:** Monthly  

## Table of Contents

1. [Introduction](#introduction)
2. [Database Server Failure](#database-server-failure)
3. [Application Server Failure](#application-server-failure)
4. [Network Infrastructure Failure](#network-infrastructure-failure)
5. [Storage System Failure](#storage-system-failure)
6. [Cloud Provider Regional Failure](#cloud-provider-regional-failure)
7. [Security Incident Response](#security-incident-response)
8. [Natural Disaster Response](#natural-disaster-response)
9. [Recovery Verification Checklist](#recovery-verification-checklist)

## Introduction

This document provides step-by-step procedures for responding to various infrastructure disasters and failures. Each runbook includes:

- **Pre-disaster preparation steps**
- **Immediate response actions**
- **Recovery procedures**
- **Verification checkpoints**
- **Rollback procedures**

**Emergency Contacts:**
- Infrastructure Manager: +1-555-0401
- On-Call Engineer: +1-555-0601
- Cloud Support: +1-800-XXX-XXXX

## Database Server Failure

### Scenario: PostgreSQL Primary Server Failure

#### Immediate Response (0-15 minutes)

**Step 1: Assess the Situation**
```bash
# Check server status
curl -I http://monitoring.company.com/health/database

# Check replication status
ssh db-admin@backup-server "sudo -u postgres pg_controldata /var/lib/postgresql/data"

# Verify connectivity
nc -zv postgres-server 5432
```

**Step 2: Confirm Primary Failure**
- Server unreachable via network
- Database connections failing
- Health check endpoints not responding
- Replication lag exceeds threshold (5+ minutes)

**Step 3: Activate On-Call Engineer**
```bash
# Send alert
curl -X POST -H 'Content-type: application/json' \
    --data '{"text":"DB-ALERT: PostgreSQL primary server failure detected"}' \
    $SLACK_WEBHOOK_URL

# Page on-call engineer
curl -X POST -H 'Content-Type: application/json' \
    -d '{"routing_key":"$PAGERDUTY_ROUTING_KEY","event_type":"trigger","dedup_key":"db-failure","payload":{"summary":"PostgreSQL primary server failure"}}' \
    $PAGERDUTY_API_URL
```

#### Failover Process (15-30 minutes)

**Step 4: Promote Standby to Primary**
```bash
# Connect to standby server
ssh db-admin@standby-server

# Promote standby server
sudo -u postgres pg_ctl promote -D /var/lib/postgresql/data

# Verify promotion
sudo -u postgres pg_ctl status -D /var/lib/postgresql/data
```

**Step 5: Update Application Configuration**
```bash
# Update connection strings
sed -i 's/postgres-server/standby-server/' /etc/app/database.yml

# Restart application services
sudo systemctl restart application

# Verify application connectivity
psql -h standby-server -U app_user -d production_db -c "SELECT 1;"
```

**Step 6: Configure New Standby**
```bash
# Build new standby from promoted primary
pg_basebackup -h standby-server -D /var/lib/postgresql/data_replica \
    -U replication_user -v -P -R

# Configure replication
echo "primary_conninfo = 'host=standby-server port=5432 user=replication_user'" \
    >> /var/lib/postgresql/data_replica/postgresql.conf
```

#### Verification (30-45 minutes)

**Step 7: Verify System Operation**
```sql
-- Check database connectivity
SELECT COUNT(*) FROM users LIMIT 1;

-- Verify replication
SELECT * FROM pg_stat_replication;

-- Check critical tables
SELECT COUNT(*) FROM transactions;
SELECT COUNT(*) FROM orders;
```

**Step 8: Performance Validation**
```bash
# Run basic queries
time psql -h standby-server -U app_user -d production_db \
    -c "SELECT COUNT(*) FROM users;"

# Check connection pool
curl http://application-server:8080/health/database
```

### Rollback Procedure

If promotion fails or issues arise:

```bash
# Demote recently promoted server
sudo -u postgres pg_ctl promote -D /var/lib/postgresql/data -m immediate

# Restore original configuration
sed -i 's/standby-server/postgres-server/' /etc/app/database.yml

# Restart application
sudo systemctl restart application
```

## Application Server Failure

### Scenario: Critical Application Server Down

#### Immediate Response (0-10 minutes)

**Step 1: Assess Impact**
```bash
# Check load balancer status
curl -I http://load-balancer/health

# Verify remaining servers
for server in app-server-01 app-server-02 app-server-03; do
    ssh $server "curl -I http://localhost:8080/health"
done

# Check application metrics
curl http://monitoring.company.com/metrics | grep app_server_status
```

**Step 2: Load Balancer Adjustment**
```bash
# Remove failed server from rotation
aws elbv2 modify-listener --listener-arn $LISTENER_ARN \
    --default-actions Type=fixed-response,FixedResponseConfig='{MessageBody="Server temporarily unavailable",StatusCode="503",ContentType="text/plain"}'

# Verify traffic redistribution
watch -n 5 'curl -s http://load-balancer/health | jq .'
```

#### Recovery Process (10-25 minutes)

**Step 3: Service Restart on Failed Server**
```bash
# Connect to failed server
ssh app-admin@failed-server

# Check system resources
free -h
df -h
top -bn1 | head -20

# Restart application service
sudo systemctl restart application
sudo systemctl status application

# Verify startup
curl -I http://localhost:8080/health
```

**Step 4: If Service Won't Restart**
```bash
# Check application logs
sudo journalctl -u application -n 50

# Check system logs
sudo tail -f /var/log/syslog

# Validate configuration
sudo -u app_user /opt/application/bin/validate-config

# Check dependencies
sudo systemctl status postgresql
sudo systemctl status redis
```

**Step 5: Server Replacement (if needed)**
```bash
# Launch new instance
aws ec2 run-instances --image-id ami-xxxxx \
    --count 1 --instance-type t3.medium \
    --key-name prod-keypair --security-group-ids sg-xxxxx \
    --tag-specifications 'ResourceType=instance,Tags=[{Key=Name,Value=app-server-04}]'

# Run bootstrap script
ssh new-server "curl -s https://bootstrap.company.com/app-server.sh | bash"
```

#### Verification (25-30 minutes)

**Step 6: Application Validation**
```bash
# Test all endpoints
for endpoint in /api/users /api/orders /api/payments; do
    curl -f http://load-balancer$endpoint || echo "FAILED: $endpoint"
done

# Verify critical business functions
curl -X POST http://load-balancer/api/test-transaction \
    -H "Content-Type: application/json" \
    -d '{"amount": 100, "currency": "USD"}'

# Check error rates
curl http://monitoring.company.com/metrics | grep error_rate
```

## Network Infrastructure Failure

### Scenario: Data Center Network Outage

#### Immediate Assessment (0-5 minutes)

**Step 1: Verify Network Connectivity**
```bash
# Test internal connectivity
ping -c 3 gateway.company.com

# Test external connectivity
ping -c 3 8.8.8.8

# Check DNS resolution
nslookup application.company.com

# Verify VPN connections
ping -c 3 vpn.company.com
```

**Step 2: Identify Scope**
- Internal network only
- External connectivity only
- Partial network failure
- Complete network failure

#### Response Procedures

**Step 3: Internal Network Failure**
```bash
# Switch to backup network
sudo ip route del default
sudo ip route add default via 192.168.1.1

# Update DNS if needed
sudo systemctl restart systemd-resolved

# Verify connectivity
ping -c 3 gateway.company.com
```

**Step 4: External Network Failure**
```bash
# Check ISP status
curl -I http://status.isp.com

# Activate backup ISP connection
sudo ifdown eth1
sudo ifup backup-isp

# Update routing
sudo ip route add default via 10.0.1.1

# Verify connectivity
ping -c 3 8.8.8.8
```

**Step 5: DNS Failover**
```bash
# Switch to backup DNS servers
echo "nameserver 8.8.4.4" > /etc/resolv.conf
echo "nameserver 208.67.222.222" >> /etc/resolv.conf

# Clear DNS cache
sudo systemd-resolve --flush-caches

# Test resolution
nslookup application.company.com
```

## Storage System Failure

### Scenario: Network Attached Storage (NAS) Failure

#### Immediate Response (0-10 minutes)

**Step 1: Assess Storage Impact**
```bash
# Check storage accessibility
df -h
mount | grep nfs

# Check application impact
curl -I http://application-server:8080/health

# Verify database storage
sudo -u postgres psql -c "SELECT pg_database_size('production_db');"
```

**Step 2: Switch to Backup Storage**
```bash
# Unmount failed storage
sudo umount /mnt/production-storage

# Mount backup storage
sudo mount -t nfs backup-nas.company.com:/backup /mnt/production-storage

# Verify mount
df -h | grep production-storage

# Update application configuration
sudo sed -i 's/failed-nas/backup-nas/' /etc/app/storage.yml
```

#### Recovery Process (10-60 minutes)

**Step 3: Data Recovery**
```bash
# Sync data from backup storage
rsync -av --progress /mnt/production-storage/ /mnt/backup-storage/

# Verify data integrity
find /mnt/production-storage -type f -exec sha256sum {} \; > /tmp/checksums.txt

# Compare with known good checksums
diff /tmp/checksums.txt /etc/app/checksums.sha256
```

**Step 4: Service Restoration**
```bash
# Restart application services
sudo systemctl restart application

# Verify file access
curl -I http://application-server:8080/api/files/test

# Test critical file operations
touch /mnt/production-storage/test-file
ls -la /mnt/production-storage/test-file
rm /mnt/production-storage/test-file
```

## Cloud Provider Regional Failure

### Scenario: AWS us-east-1 Region Failure

#### Immediate Response (0-15 minutes)

**Step 1: Assess Regional Impact**
```bash
# Check AWS status
curl https://status.aws.amazon.com/rss/all.rss | grep us-east-1

# Test cross-region connectivity
aws ec2 describe-instances --region us-west-2 --query 'Reservations[0].Instances[0].State'

# Check DNS resolution
dig +short application.company.com
```

**Step 2: Activate DR Region**
```bash
# Promote DR region
aws route53 change-resource-record-sets --hosted-zone-id Z123456789 \
    --change-batch file://dr-promotion.json

# Start DR database cluster
aws rds failover-db-cluster --db-cluster-identifier production-cluster-us-west-2

# Start DR application servers
aws ec2 start-instances --instance-ids i-xxxxxxxxx
```

**Step 3: Verify DR Site**
```bash
# Test DR connectivity
curl -I http://dr-site.company.com/health

# Verify database connectivity
psql -h dr-db.company.com -U app_user -d production_db -c "SELECT 1;"

# Check application functionality
curl http://dr-site.company.com/api/status
```

#### Recovery Process (15-120 minutes)

**Step 4: Data Synchronization**
```bash
# Sync recent data from failed region (if accessible)
aws s3 sync s3://bucket-us-east-1/ s3://bucket-us-west-2/ --region us-west-2

# Verify data consistency
aws s3api head-object --bucket bucket-us-west-2 --key important-file.txt
```

**Step 5: Full Production Switch**
```bash
# Update all DNS records
aws route53 change-resource-record-sets --hosted-zone-id Z123456789 \
    --change-batch file://full-migration.json

# Verify traffic routing
dig +short application.company.com

# Monitor traffic distribution
watch -n 5 'curl -s http://dr-site.company.com/metrics | jq .requests_per_second'
```

## Security Incident Response

### Scenario: Security Breach Detected

#### Immediate Response (0-5 minutes)

**Step 1: Containment**
```bash
# Isolate affected systems
sudo iptables -A INPUT -j DROP

# Disable compromised accounts
sudo usermod -L compromised-user

# Preserve evidence
sudo dd if=/dev/sda of=/forensics/disk-image.img bs=4M
sudo tar -czf /forensics/logs-$(date +%Y%m%d).tar.gz /var/log
```

**Step 2: Notification**
```bash
# Alert security team
curl -X POST -H 'Content-type: application/json' \
    --data '{"text":"SECURITY-ALERT: Incident detected on $(hostname)"}' \
    $SECURITY_SLACK_WEBHOOK

# Contact incident response team
echo "Security incident detected" | mail -s "URGENT: Security Incident" security@company.com
```

#### Investigation Process (5-60 minutes)

**Step 3: Forensic Analysis**
```bash
# Check system logs
sudo grep "failed password" /var/log/auth.log | tail -20

# Network connections
sudo netstat -tuln | grep ESTABLISHED

# Running processes
ps aux | grep -v grep | grep suspicious

# File changes
find /etc -type f -mmin -60 -ls
```

**Step 4: System Cleanup**
```bash
# Remove malicious files
sudo find /tmp -name "*.sh" -exec rm -f {} \;

# Reset passwords
sudo passwd --expire compromised-user

# Update security rules
sudo iptables -F
sudo iptables -A INPUT -p tcp --dport 22 -s allowed-ips.txt -j ACCEPT
```

## Natural Disaster Response

### Scenario: Data Center Natural Disaster

#### Immediate Response (0-30 minutes)

**Step 1: Damage Assessment**
```bash
# Check remote systems
ping -c 3 dc-server-01
ping -c 3 dc-server-02

# Verify power status
curl http://ups-monitor.company.com/status

# Check HVAC status
curl http://climate-monitor.company.com/status
```

**Step 2: Activate Cloud DR**
```bash
# Launch cloud instances
aws ec2 run-instances --image-id ami-xxxxx \
    --count 5 --instance-type t3.large \
    --key-name cloud-dr-key --security-group-ids sg-cloud-dr \
    --subnet-id subnet-cloud-dr

# Start database clusters
aws rds create-db-cluster --db-cluster-identifier cloud-dr-cluster \
    --engine aurora-postgresql --master-username admin \
    --master-user-password $(openssl rand -base64 32)
```

**Step 3: Data Recovery**
```bash
# Restore from latest backup
aws s3 cp s3://backup-bucket/latest-backup.tar.gz - | tar -xz -C /opt/restore

# Restore database
/opt/disaster-recovery/scripts/database-restore.sh \
    --database postgresql \
    --backup /opt/restore/latest-backup.sql.gpg \
    --target-db production_db
```

## Recovery Verification Checklist

### Database Systems

- [ ] Database connections successful
- [ ] Replication status healthy
- [ ] Critical tables accessible
- [ ] Transaction processing operational
- [ ] Backup creation scheduled
- [ ] Monitoring alerts configured

### Application Services

- [ ] All endpoints responding
- [ ] Authentication working
- [ ] Session management operational
- [ ] Third-party integrations functional
- [ ] Performance metrics acceptable
- [ ] Error rates within normal range

### Infrastructure

- [ ] Network connectivity established
- [ ] DNS resolution working
- [ ] Load balancing operational
- [ ] Storage systems accessible
- [ ] Monitoring systems active
- [ ] Logging systems functional

### Security

- [ ] SSL certificates valid
- [ ] Access controls enforced
- [ ] Audit logs capturing
- [ ] Intrusion detection active
- [ ] Vulnerability scans completed
- [ ] Incident response ready

---

**Emergency Contact Information:**
- Infrastructure Manager: +1-555-0401
- Network Engineer: +1-555-0301
- Security Team: +1-555-0701
- Cloud Support: +1-800-XXX-XXXX

**Document Control:**
- Version: 1.0
- Last Review: 2025-10-30
- Next Review: 2025-11-30
- Owner: Infrastructure Team