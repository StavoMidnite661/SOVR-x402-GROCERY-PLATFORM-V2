# Data Retention and Archival Policies

**Document Version:** 1.0  
**Last Updated:** 2025-10-30  
**Owner:** Data Governance Team  
**Review Frequency:** Annually  
**Compliance Framework:** GDPR, SOX, HIPAA, PCI-DSS, FINRA  

## Executive Summary

This document establishes comprehensive data retention and archival policies ensuring compliance with regulatory requirements while optimizing storage costs and maintaining data accessibility for business needs.

## Table of Contents

1. [Policy Overview](#policy-overview)
2. [Regulatory Compliance Framework](#regulatory-compliance-framework)
3. [Data Classification Matrix](#data-classification-matrix)
4. [Retention Schedules by Data Type](#retention-schedules-by-data-type)
5. [Archive Storage Strategy](#archive-storage-strategy)
6. [Automated Retention Management](#automated-retention-management)
7. [Legal Hold Procedures](#legal-hold-procedures)
8. [Data Destruction Protocols](#data-destruction-protocols)
9. [Monitoring and Compliance](#monitoring-and-compliance)
10. [Implementation Guidelines](#implementation-guidelines)

## Policy Overview

### Policy Objectives

- **Compliance:** Meet all applicable legal and regulatory requirements
- **Cost Optimization:** Minimize storage costs through intelligent tiering
- **Data Governance:** Maintain clear data lifecycle management
- **Business Continuity:** Ensure data availability for legal and business needs
- **Risk Mitigation:** Protect sensitive data through secure destruction

### Scope and Applicability

This policy applies to:
- All electronic data stored on company systems
- Cloud storage and backup systems
- Physical media containing company data
- Third-party data processing systems
- Archived data in offsite storage

### Key Definitions

| Term | Definition |
|------|------------|
| Active Data | Data currently in use for business operations |
| Archived Data | Data retained for compliance or historical reference |
| Legal Hold | Suspension of data destruction due to legal proceedings |
| Retention Period | Time period data must be kept before destruction |
| Secure Destruction | Data removal using approved cryptographic methods |

## Regulatory Compliance Framework

### GDPR (General Data Protection Regulation)

**Article 5 - Data Processing Principles:**
```sql
-- GDPR compliance tracking
CREATE TABLE gdpr_compliance_log (
    record_id SERIAL PRIMARY KEY,
    data_subject_id VARCHAR(100),
    data_category VARCHAR(100),
    processing_purpose TEXT,
    retention_period INTERVAL,
    legal_basis VARCHAR(100),
    created_at TIMESTAMP,
    scheduled_deletion TIMESTAMP,
    deletion_status VARCHAR(20)
);

-- Automated GDPR deletion
CREATE OR REPLACE FUNCTION gdpr_auto_deletion()
RETURNS TRIGGER AS $$
BEGIN
    -- Check if scheduled deletion time has passed
    IF OLD.scheduled_deletion <= NOW() AND OLD.deletion_status = 'pending' THEN
        -- Delete personal data
        DELETE FROM user_data WHERE subject_id = OLD.data_subject_id;
        
        -- Log deletion
        INSERT INTO gdpr_deletion_log (
            subject_id, deletion_date, deleted_by, reason
        ) VALUES (
            OLD.data_subject_id, NOW(), 'auto_system', 'Retention period expired'
        );
        
        OLD.deletion_status := 'completed';
    END IF;
    
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;
```

### SOX (Sarbanes-Oxley Act)

**Section 802 - Document Retention Requirements:**
- Financial records: 7 years minimum
- Audit work papers: 7 years minimum
- Electronic communications: 7 years minimum

### HIPAA (Health Insurance Portability and Accountability Act)

**Administrative Safeguards:**
```bash
# HIPAA data retention script
#!/bin/bash
hipaa_data_retention() {
    local data_type="$1"
    
    case "$data_type" in
        "medical_records")
            # 6 years from creation or last modification
            retention_period=6
            ;;
        "protected_health_info")
            # 6 years from date of creation or last amendment
            retention_period=6
            ;;
        "audit_logs")
            # 6 years from creation
            retention_period=6
            ;;
    esac
    
    log "HIPAA retention: $data_type - $retention_period years"
    
    # Archive to HIPAA-compliant storage
    archive_hipaa_data "$data_type" "$retention_period"
}
```

### PCI-DSS (Payment Card Industry Data Security Standard)

**Requirement 3.2 - Cardholder Data Retention:**
```sql
-- PCI-DSS compliant data retention
CREATE TABLE pci_data_retention (
    card_id VARCHAR(100) PRIMARY KEY,
    card_holder_name VARCHAR(255),
    encrypted_card_number TEXT,
    storage_date TIMESTAMP,
    retention_expiry TIMESTAMP,
    deletion_date TIMESTAMP,
    deletion_method VARCHAR(50)
);

-- Automated PCI data purging
CREATE OR REPLACE FUNCTION purge_expired_pci_data()
RETURNS INTEGER AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    -- Mark expired PCI data for deletion
    UPDATE pci_data_retention 
    SET 
        deletion_date = NOW(),
        deletion_method = 'automated_purge'
    WHERE retention_expiry <= NOW() 
    AND deletion_date IS NULL;
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    
    -- Log purging activity
    INSERT INTO security_audit_log (
        event_type, event_description, affected_records, timestamp
    ) VALUES (
        'PCI_DATA_PURGE',
        'Expired PCI data marked for secure deletion',
        deleted_count,
        NOW()
    );
    
    RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;
```

## Data Classification Matrix

### Classification Levels

| Level | Description | Examples | Access Controls | Encryption Required |
|-------|-------------|----------|----------------|-------------------|
| **Public** | Can be freely shared | Marketing materials, press releases | Standard | Optional |
| **Internal** | For internal use only | Policies, procedures, internal communications | Role-based | AES-256 |
| **Confidential** | Restricted access | Financial data, employee records | Need-to-know | AES-256 + Key Management |
| **Restricted** | Highest security | Customer PII, payment data, trade secrets | Strict approval | AES-256 + HSM |
| **Regulatory** | Legal/regulatory requirements | Compliance reports, audit logs | Audit trail | AES-256 + Immutable storage |

### Data Type Classification

```python
#!/usr/bin/env python3
"""
Data Classification System
"""
import json
from enum import Enum
from datetime import datetime, timedelta

class ClassificationLevel(Enum):
    PUBLIC = "public"
    INTERNAL = "internal"
    CONFIDENTIAL = "confidential"
    RESTRICTED = "restricted"
    REGULATORY = "regulatory"

class DataClassifier:
    def __init__(self):
        self.classification_rules = {
            "financial_data": ClassificationLevel.RESTRICTED,
            "customer_pii": ClassificationLevel.RESTRICTED,
            "payment_data": ClassificationLevel.RESTRICTED,
            "employee_records": ClassificationLevel.CONFIDENTIAL,
            "audit_logs": ClassificationLevel.REGULATORY,
            "system_logs": ClassificationLevel.INTERNAL,
            "marketing_content": ClassificationLevel.PUBLIC,
            "contracts": ClassificationLevel.CONFIDENTIAL,
            "legal_documents": ClassificationLevel.REGULATORY,
            "medical_records": ClassificationLevel.RESTRICTED
        }
    
    def classify_data(self, data_type, content_sample):
        """Classify data based on type and content analysis"""
        
        # Get base classification from rules
        base_classification = self.classification_rules.get(
            data_type, ClassificationLevel.INTERNAL
        )
        
        # Perform content analysis for reclassification
        actual_classification = self.analyze_content(
            content_sample, base_classification
        )
        
        return actual_classification
    
    def analyze_content(self, content, base_classification):
        """Analyze content for sensitive data indicators"""
        
        sensitive_patterns = {
            "ssn": r"\b\d{3}-\d{2}-\d{4}\b",
            "credit_card": r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}[\s-]?\d{4}\b",
            "email": r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b",
            "phone": r"\b\d{3}[-.]?\d{3}[-.]?\d{4}\b"
        }
        
        import re
        
        # Check for sensitive patterns
        for pattern_name, pattern in sensitive_patterns.items():
            if re.search(pattern, content, re.IGNORECASE):
                return ClassificationLevel.RESTRICTED
        
        return base_classification
```

## Retention Schedules by Data Type

### Financial Data

| Data Type | Retention Period | Regulatory Basis | Archive Location |
|-----------|-----------------|------------------|------------------|
| **Transaction Records** | 7 years | SOX Section 802 | Cold storage tier 3 |
| **Bank Statements** | 7 years | SOX, IRS requirements | Cold storage tier 3 |
| **Financial Reports** | 7 years | SOX Section 404 | Cold storage tier 2 |
| **Audit Work Papers** | 7 years | SOX Section 802 | Cold storage tier 3 |
| **Tax Returns** | 10 years | IRS Publication 583 | Cold storage tier 3 |
| **Payment Processing Logs** | 5 years | PCI-DSS Requirement 10 | Hot storage tier 2 |

### Customer Data

| Data Type | Retention Period | Regulatory Basis | Deletion Process |
|-----------|-----------------|------------------|------------------|
| **Customer Profiles** | 7 years after last activity | SOX, business needs | Cryptographic erasure |
| **Purchase History** | 7 years | SOX, business needs | Cryptographic erasure |
| **Support Tickets** | 3 years after closure | GDPR Article 5 | Secure deletion |
| **Communication Records** | 2 years after last interaction | GDPR Article 5 | Secure deletion |
| **Marketing Preferences** | Until consent withdrawn | GDPR Article 6 | Immediate deletion |

### Employee Data

| Data Type | Retention Period | Regulatory Basis | Archive Location |
|-----------|-----------------|------------------|------------------|
| **Employment Records** | 7 years after termination | EEOC, SOX | Cold storage tier 2 |
| **Payroll Records** | 7 years | IRS requirements | Cold storage tier 3 |
| **Performance Reviews** | 7 years after termination | EEOC, SOX | Cold storage tier 2 |
| **Medical Records** | 30 years | OSHA requirements | Cold storage tier 4 |
| **I-9 Forms** | 3 years after hire or 1 year after termination | Immigration law | Cold storage tier 2 |

### System Data

| Data Type | Retention Period | Business Justification | Archive Strategy |
|-----------|-----------------|------------------------|------------------|
| **System Logs** | 90 days active, 1 year archived | Security monitoring | Automatic rotation |
| **Application Logs** | 30 days active, 6 months archived | Debugging, analysis | Compressed storage |
| **Backup Files** | As per primary data | Disaster recovery | Geographic redundancy |
| **Configuration Files** | Permanent with version history | System recovery | Version control |
| **Code Repositories** | Permanent with business justification | Development tracking | Git + offsite backup |

## Archive Storage Strategy

### Storage Tier Architecture

```yaml
# Archive Storage Configuration
storage_tiers:
  tier_1_hot:
    description: "Frequently accessed archived data"
    storage_class: "Standard-IA"
    access_time: "< 5 minutes"
    cost_per_gb_month: "$0.013"
    retention_max: "1 year"
    
  tier_2_warm:
    description: "Infrequently accessed archived data"
    storage_class: "Glacier"
    access_time: "3-5 hours"
    cost_per_gb_month: "$0.004"
    retention_max: "7 years"
    
  tier_3_cold:
    description: "Long-term archival storage"
    storage_class: "Glacier Deep Archive"
    access_time: "12-48 hours"
    cost_per_gb_month: "$0.0009"
    retention_max: "Unlimited"
    
  tier_4_immutable:
    description: "Regulatory compliance storage"
    storage_class: "Write-Once-Read-Many"
    access_time: "24-72 hours"
    cost_per_gb_month: "$0.05"
    retention_max: "Legal requirement"
```

### Archive Management Scripts

```bash
#!/bin/bash
# Automated Archive Management

manage_data_archive() {
    local data_type="$1"
    local classification_level="$2"
    local retention_period="$3"
    
    log "Starting archive management for: $data_type"
    
    # Determine storage tier based on classification and retention
    local storage_tier=$(determine_storage_tier "$classification_level" "$retention_period")
    
    # Archive data to appropriate tier
    archive_to_tier "$data_type" "$storage_tier"
    
    # Set retention policy
    set_retention_policy "$data_type" "$retention_period"
    
    # Configure lifecycle rules
    configure_lifecycle_rules "$data_type" "$storage_tier"
    
    # Verify archive integrity
    verify_archive_integrity "$data_type"
}

determine_storage_tier() {
    local classification="$1"
    local retention="$2"
    
    case "$classification" in
        "regulatory")
            if [[ "$retention" -gt 10 ]]; then
                echo "tier_4_immutable"
            else
                echo "tier_3_cold"
            fi
            ;;
        "restricted")
            echo "tier_3_cold"
            ;;
        "confidential")
            echo "tier_2_warm"
            ;;
        "internal")
            echo "tier_1_hot"
            ;;
        *)
            echo "tier_1_hot"
            ;;
    esac
}

archive_to_tier() {
    local data_type="$1"
    local tier="$2"
    
    log "Archiving $data_type to $tier"
    
    case "$tier" in
        "tier_1_hot")
            aws s3 cp "s3://primary-storage/${data_type}/" \
                     "s3://archive-hot/${data_type}/" \
                     --storage-class STANDARD_IA
            ;;
        "tier_2_warm")
            aws s3 cp "s3://primary-storage/${data_type}/" \
                     "s3://archive-warm/${data_type}/" \
                     --storage-class GLACIER
            ;;
        "tier_3_cold")
            aws s3 cp "s3://primary-storage/${data_type}/" \
                     "s3://archive-cold/${data_type}/" \
                     --storage-class DEEP_ARCHIVE
            ;;
        "tier_4_immutable")
            aws s3api put-object-retention \
                --bucket "archive-immutable" \
                --key "${data_type}/" \
                --retention Mode=COMPLIANCE,RetainUntilDate=$(date -d "+10 years" +%Y-%m-%d)
            ;;
    esac
}
```

## Automated Retention Management

### Retention Policy Engine

```python
#!/usr/bin/env python3
"""
Automated Data Retention Management System
"""
import json
import boto3
from datetime import datetime, timedelta
import psycopg2

class RetentionPolicyEngine:
    def __init__(self):
        self.s3_client = boto3.client('s3')
        self.db_connection = psycopg2.connect(
            host="database.company.com",
            database="data_governance",
            user="retention_admin",
            password="${DB_PASSWORD}"
        )
        self.rds_client = boto3.client('rds')
    
    def evaluate_retention_policies(self):
        """Evaluate all data against retention policies"""
        
        # Query for data approaching retention expiry
        expired_data = self.get_expired_data()
        
        for data_item in expired_data:
            self.process_expired_data(data_item)
    
    def get_expired_data(self):
        """Get data items that have passed retention period"""
        
        query = """
        SELECT 
            data_id,
            data_type,
            storage_location,
            classification_level,
            retention_period,
            created_date,
            last_accessed,
            legal_hold_status
        FROM data_inventory
        WHERE 
            created_date + retention_period <= NOW()
            AND legal_hold_status = FALSE
            AND deletion_status != 'completed'
        ORDER BY created_date
        """
        
        cursor = self.db_connection.cursor()
        cursor.execute(query)
        return cursor.fetchall()
    
    def process_expired_data(self, data_item):
        """Process data that has exceeded retention period"""
        
        data_id, data_type, storage_location, classification, \
        retention_period, created_date, last_accessed, legal_hold = data_item
        
        # Check if data needs to be retained longer
        if self.check_business_justification(data_id):
            self.extend_retention_period(data_id)
            return
        
        # Determine destruction method based on classification
        destruction_method = self.get_destruction_method(classification)
        
        # Execute secure deletion
        if self.secure_delete_data(storage_location, destruction_method):
            self.update_deletion_status(data_id, "completed")
            self.log_deletion_activity(data_id, destruction_method)
        else:
            self.update_deletion_status(data_id, "failed")
    
    def secure_delete_data(self, storage_location, method):
        """Securely delete data based on method"""
        
        try:
            if storage_location.startswith('s3://'):
                # S3 deletion
                bucket, key = storage_location.replace('s3://', '').split('/', 1)
                self.s3_client.delete_object(Bucket=bucket, Key=key)
                
            elif storage_location.startswith('rds:'):
                # Database deletion
                database_name = storage_location.replace('rds:', '')
                self.delete_database_records(database_name)
            
            return True
            
        except Exception as e:
            self.log_error(f"Secure deletion failed: {str(e)}")
            return False
    
    def get_destruction_method(self, classification):
        """Determine destruction method based on data classification"""
        
        destruction_methods = {
            "public": "standard_delete",
            "internal": "standard_delete",
            "confidential": "cryptographic_erasure",
            "restricted": "cryptographic_erasure",
            "regulatory": "physical_destruction"
        }
        
        return destruction_methods.get(classification, "standard_delete")
    
    def cryptographic_erasure(self, data_location):
        """Perform cryptographic erasure (crypto-shredding)"""
        
        # Generate new encryption key for the data
        new_key = self.generate_encryption_key()
        
        # Re-encrypt data with new key (making old data irretrievable)
        self.reencrypt_data(data_location, new_key)
        
        # Delete encryption key from key management system
        self.delete_encryption_key(new_key)
        
        return True
    
    def generate_encryption_key(self):
        """Generate cryptographically secure key"""
        import secrets
        return secrets.token_bytes(32)
```

### Lifecycle Management Configuration

```json
{
  "lifecycle_policies": [
    {
      "id": "financial_data_lifecycle",
      "filter": {
        "prefix": "financial/",
        "classification": "confidential"
      },
      "transitions": [
        {
          "days": 30,
          "storage_class": "STANDARD_IA"
        },
        {
          "days": 90,
          "storage_class": "GLACIER"
        },
        {
          "days": 2555,
          "storage_class": "DEEP_ARCHIVE"
        }
      ],
      "expiration": {
        "days": 2555,
        "expired_object_delete_marker": true
      }
    },
    {
      "id": "customer_data_lifecycle",
      "filter": {
        "prefix": "customer/",
        "classification": "restricted"
      },
      "transitions": [
        {
          "days": 90,
          "storage_class": "GLACIER"
        }
      ],
      "expiration": {
        "days": 2555,
        "expired_object_delete_marker": false
      },
      "noncurrent_version_expiration": {
        "noncurrent_days": 30
      }
    }
  ]
}
```

## Legal Hold Procedures

### Legal Hold Management

```sql
-- Legal hold tracking system
CREATE TABLE legal_holds (
    hold_id VARCHAR(50) PRIMARY KEY,
    case_number VARCHAR(50),
    hold_description TEXT,
    data_types_affected TEXT[],
    start_date TIMESTAMP,
    end_date TIMESTAMP,
    hold_status VARCHAR(20) DEFAULT 'active',
    issued_by VARCHAR(100),
    legal_counsel VARCHAR(100),
    retention_override BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP,
    updated_at TIMESTAMP
);

-- Data items under legal hold
CREATE TABLE data_legal_holds (
    data_id VARCHAR(100),
    hold_id VARCHAR(50),
    hold_date TIMESTAMP,
    PRIMARY KEY (data_id, hold_id),
    FOREIGN KEY (hold_id) REFERENCES legal_holds(hold_id)
);

-- Trigger to prevent deletion of data under legal hold
CREATE OR REPLACE FUNCTION prevent_legal_hold_deletion()
RETURNS TRIGGER AS $$
BEGIN
    -- Check if data is under legal hold
    IF EXISTS (
        SELECT 1 FROM data_legal_holds dhl
        JOIN legal_holds lh ON dhl.hold_id = lh.hold_id
        WHERE dhl.data_id = OLD.data_id
        AND lh.hold_status = 'active'
    ) THEN
        RAISE EXCEPTION 'Cannot delete data under active legal hold';
    END IF;
    
    RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER legal_hold_protection
    BEFORE DELETE ON data_inventory
    FOR EACH ROW
    EXECUTE FUNCTION prevent_legal_hold_deletion();
```

### Legal Hold Workflow

```bash
#!/bin/bash
# Legal Hold Management Script

place_legal_hold() {
    local data_identifier="$1"
    local case_number="$2"
    local hold_description="$3"
    
    log "Placing legal hold on data: $data_identifier for case: $case_number"
    
    # Generate hold ID
    local hold_id="LH_$(date +%Y%m%d)_$(uuidgen | cut -c1-8)"
    
    # Create legal hold record
    psql -d data_governance -c "
        INSERT INTO legal_holds (
            hold_id, case_number, hold_description,
            data_types_affected, start_date, issued_by
        ) VALUES (
            '$hold_id', '$case_number', '$hold_description',
            ARRAY['$data_identifier'], NOW(), 'legal_team'
        )
    "
    
    # Link data to legal hold
    psql -d data_governance -c "
        INSERT INTO data_legal_holds (data_id, hold_id, hold_date)
        SELECT data_id, '$hold_id', NOW()
        FROM data_inventory
        WHERE data_id LIKE '%$data_identifier%'
    "
    
    # Prevent automatic deletion
    update_retention_policies "$data_identifier" "$hold_id"
    
    log "Legal hold placed: $hold_id"
}

release_legal_hold() {
    local hold_id="$1"
    
    log "Releasing legal hold: $hold_id"
    
    # Update hold status
    psql -d data_governance -c "
        UPDATE legal_holds 
        SET hold_status = 'released', end_date = NOW()
        WHERE hold_id = '$hold_id'
    "
    
    # Resume normal retention processing
    resume_retention_processing "$hold_id"
    
    log "Legal hold released: $hold_id"
}
```

## Data Destruction Protocols

### Secure Destruction Methods

```bash
#!/bin/bash
# Secure Data Destruction

secure_data_destruction() {
    local data_location="$1"
    local classification="$2"
    local destruction_method="$3"
    
    log "Starting secure destruction of $data_location (Classification: $classification)"
    
    # Backup destruction log
    local destruction_log="/workspace/disaster-recovery/logs/destruction_$(date +%Y%m%d).log"
    
    case "$destruction_method" in
        "standard_delete")
            standard_deletion "$data_location"
            ;;
        "cryptographic_erasure")
            crypto_shredding "$data_location"
            ;;
        "overwrite")
            multi_pass_overwrite "$data_location"
            ;;
        "physical_destruction")
            physical_media_destruction "$data_location"
            ;;
    esac
    
    # Verify destruction
    if verify_destruction "$data_location"; then
        log "Destruction verified for $data_location" | tee -a "$destruction_log"
        update_destruction_record "$data_location" "verified"
    else
        log "Destruction verification failed for $data_location" | tee -a "$destruction_log"
        update_destruction_record "$data_location" "failed"
    fi
}

crypto_shredding() {
    local data_location="$1"
    
    log "Performing cryptographic erasure on $data_location"
    
    # Generate new encryption key
    local new_key=$(openssl rand -base64 32)
    
    # Re-encrypt data with new key
    if [[ "$data_location" == s3://* ]]; then
        # S3 object crypto-shredding
        local bucket=$(echo "$data_location" | cut -d'/' -f3)
        local key=$(echo "$data_location" | cut -d'/' -f4-)
        
        # Download, re-encrypt, and upload
        aws s3 cp "$data_location" /tmp/temp_encrypted
        gpg --cipher-algo AES256 --symmetric \
            --output /tmp/reencrypted_data.gpg \
            --passphrase "$new_key" /tmp/temp_encrypted
        
        aws s3 cp /tmp/reencrypted_data.gpg "$data_location" \
            --server-side-encryption AES256
        
        # Delete encryption key
        aws kms decrypt --ciphertext-blob fileb:///tmp/reencrypted_data.gpg > /dev/null 2>&1
        
    elif [[ "$data_location" == postgres://* ]]; then
        # Database crypto-shredding
        psql -d data_governance -c "
            UPDATE sensitive_data 
            SET encrypted_column = encrypt_data(new_random_key(), plaintext_column)
            WHERE data_location = '$data_location'
        "
    fi
    
    # Clean up temp files
    rm -f /tmp/temp_encrypted /tmp/reencrypted_data.gpg
    
    log "Cryptographic erasure completed for $data_location"
}

multi_pass_overwrite() {
    local data_location="$1"
    
    log "Performing multi-pass overwrite on $data_location"
    
    # 3-pass overwrite (DoD 5220.22-M standard)
    local passes=3
    
    for ((i=1; i<=passes; i++)); do
        case $i in
            1)
                # Pass 1: All zeros
                dd if=/dev/zero of="$data_location" bs=1M count=100 conv=notrunc 2>/dev/null
                ;;
            2)
                # Pass 2: All ones
                dd if=/dev/one of="$data_location" bs=1M count=100 conv=notrunc 2>/dev/null
                ;;
            3)
                # Pass 3: Random data
                dd if=/dev/urandom of="$data_location" bs=1M count=100 conv=notrunc 2>/dev/null
                ;;
        esac
        
        sync
        sleep 1
    done
    
    # Final deletion
    rm -f "$data_location"
    
    log "Multi-pass overwrite completed for $data_location"
}

physical_media_destruction() {
    local media_identifier="$1"
    
    log "Scheduling physical destruction for media: $media_identifier"
    
    # Create destruction work order
    local work_order_id="PO_$(date +%Y%m%d)_$(uuidgen | cut -c1-8)"
    
    psql -d data_governance -c "
        INSERT INTO physical_destruction_requests (
            work_order_id, media_identifier, request_date,
            scheduled_destruction, destruction_method, status
        ) VALUES (
            '$work_order_id', '$media_identifier', NOW(),
            NOW() + INTERVAL '1 day', 'shredding', 'scheduled'
        )
    "
    
    # Notify physical destruction vendor
    curl -X POST -H "Content-Type: application/json" \
        -d "{
            \"work_order\": \"$work_order_id\",
            \"media_id\": \"$media_identifier\",
            \"security_level\": \"top_secret\",
            \"certification_required\": true
        }" \
        https://api.destruction-vendor.com/work-orders
    
    log "Physical destruction scheduled: $work_order_id"
}
```

### Destruction Verification

```python
#!/usr/bin/env python3
"""
Data Destruction Verification System
"""
import hashlib
import boto3
import psycopg2

class DestructionVerifier:
    def __init__(self):
        self.s3_client = boto3.client('s3')
        self.db_connection = psycopg2.connect(
            host="database.company.com",
            database="data_governance",
            user="destruction_verifier",
            password="${DB_PASSWORD}"
        )
    
    def verify_destruction(self, data_location):
        """Verify that data has been securely destroyed"""
        
        try:
            if data_location.startswith('s3://'):
                return self.verify_s3_destruction(data_location)
            elif data_location.startswith('rds:'):
                return self.verify_database_destruction(data_location)
            else:
                return self.verify_file_destruction(data_location)
                
        except Exception as e:
            self.log_error(f"Verification failed: {str(e)}")
            return False
    
    def verify_s3_destruction(self, s3_path):
        """Verify S3 object destruction"""
        
        bucket = s3_path.split('/')[2]
        key = '/'.join(s3_path.split('/')[3:])
        
        try:
            # Try to access the object
            response = self.s3_client.head_object(Bucket=bucket, Key=key)
            return False  # Object still exists
            
        except self.s3_client.exceptions.NoSuchKey:
            return True  # Object successfully deleted
            
        except Exception:
            return False  # Other error
    
    def verify_file_destruction(self, file_path):
        """Verify file system destruction"""
        
        import os
        
        try:
            # Try to access the file
            with open(file_path, 'rb') as f:
                data = f.read()
            return False  # File still exists
            
        except FileNotFoundError:
            return True  # File successfully deleted
            
        except Exception:
            return False  # Other error
    
    def update_destruction_record(self, data_id, status):
        """Update destruction verification status"""
        
        cursor = self.db_connection.cursor()
        cursor.execute("""
            UPDATE destruction_log 
            SET verification_status = %s, verified_at = NOW()
            WHERE data_id = %s
        """, (status, data_id))
        
        self.db_connection.commit()
```

## Monitoring and Compliance

### Compliance Monitoring Dashboard

```sql
-- Data retention compliance dashboard
CREATE VIEW retention_compliance_dashboard AS
SELECT 
    classification_level,
    COUNT(*) as total_records,
    COUNT(CASE WHEN deletion_status = 'pending' THEN 1 END) as pending_deletion,
    COUNT(CASE WHEN deletion_status = 'completed' THEN 1 END) as deleted_records,
    COUNT(CASE WHEN legal_hold_status = TRUE THEN 1 END) as under_legal_hold,
    ROUND(AVG(EXTRACT(EPOCH FROM (deletion_date - created_date)) / 86400), 2) as avg_retention_days
FROM data_inventory
GROUP BY classification_level
ORDER BY 
    CASE classification_level
        WHEN 'restricted' THEN 1
        WHEN 'regulatory' THEN 2
        WHEN 'confidential' THEN 3
        WHEN 'internal' THEN 4
        WHEN 'public' THEN 5
    END;
```

### Automated Compliance Reporting

```bash
#!/bin/bash
# Generate Compliance Report

generate_retention_compliance_report() {
    local report_date=$(date +%Y-%m-%d)
    local report_file="/workspace/disaster-recovery/reports/retention_compliance_${report_date}.md"
    
    log "Generating retention compliance report"
    
    # Header
    cat > "$report_file" <<EOF
# Data Retention Compliance Report

**Report Date:** $report_date  
**Generated By:** Automated Retention System  
**Compliance Period:** $(date -d "1 month ago" +%Y-%m-%d) to $report_date

## Executive Summary

EOF

    # Compliance statistics
    psql -d data_governance -t -c "
        SELECT 
            'Total Data Records: ' || COUNT(*) || 
            E'\nPending Deletion: ' || COUNT(CASE WHEN deletion_status = 'pending' THEN 1 END) ||
            E'\nCompleted Deletion: ' || COUNT(CASE WHEN deletion_status = 'completed' THEN 1 END) ||
            E'\nUnder Legal Hold: ' || COUNT(CASE WHEN legal_hold_status = TRUE THEN 1 END)
        FROM data_inventory
    " >> "$report_file"
    
    # Classification breakdown
    echo -e "\n## Data Classification Breakdown\n" >> "$report_file"
    psql -d data_governance -t -c "
        SELECT 
            classification_level || ': ' || COUNT(*) as classification_count
        FROM data_inventory 
        GROUP BY classification_level
        ORDER BY classification_level
    " >> "$report_file"
    
    # Regulatory compliance status
    echo -e "\n## Regulatory Compliance Status\n" >> "$report_file"
    
    # GDPR compliance
    echo "### GDPR Compliance" >> "$report_file"
    psql -d data_governance -t -c "
        SELECT 
            'Personal Data Records: ' || COUNT(*) ||
            E'\nSubject to Deletion: ' || COUNT(CASE WHEN scheduled_deletion <= NOW() THEN 1 END) ||
            E'\nCompleted Deletions: ' || COUNT(CASE WHEN deletion_status = 'completed' THEN 1 END)
        FROM gdpr_compliance_log
    " >> "$report_file"
    
    # SOX compliance
    echo -e "\n### SOX Compliance" >> "$report_file"
    psql -d data_governance -t -c "
        SELECT 
            'Financial Records: ' || COUNT(*) ||
            E'\nRetention Expiry: ' || COUNT(CASE WHEN retention_expiry <= NOW() THEN 1 END) ||
            E'\nArchived: ' || COUNT(CASE WHEN archive_status = 'archived' THEN 1 END)
        FROM sox_compliance_log
    " >> "$report_file"
    
    # Recommendations
    echo -e "\n## Recommendations\n" >> "$report_file"
    echo "- Review data items approaching retention expiry" >> "$report_file"
    echo "- Audit legal hold status for items exceeding retention period" >> "$report_file"
    echo "- Verify destruction compliance for completed deletions" >> "$report_file"
    echo "- Update classification levels based on business changes" >> "$report_file"
    
    # Submit to compliance system
    submit_compliance_report "$report_file"
    
    log "Compliance report generated: $report_file"
}

submit_compliance_report() {
    local report_file="$1"
    
    # Submit to compliance management system
    curl -X POST \
        -H "Authorization: Bearer $COMPLIANCE_API_TOKEN" \
        -F "report=@$report_file" \
        -F "report_type=retention_compliance" \
        -F "compliance_framework=multi_regulatory" \
        https://api.compliance.company.com/reports
    
    # Email to compliance team
    mail -s "Monthly Retention Compliance Report" \
         -a "$report_file" \
         compliance-team@company.com < /dev/null
}
```

## Implementation Guidelines

### Migration Strategy

1. **Phase 1: Assessment** (Weeks 1-2)
   - Data inventory and classification
   - Current retention analysis
   - Compliance gap identification

2. **Phase 2: Policy Definition** (Weeks 3-4)
   - Define retention schedules
   - Create classification matrix
   - Establish destruction procedures

3. **Phase 3: System Implementation** (Weeks 5-8)
   - Deploy retention automation
   - Configure storage tiers
   - Implement monitoring systems

4. **Phase 4: Testing and Validation** (Weeks 9-10)
   - Test automation systems
   - Validate compliance reporting
   - Conduct dry-run deletions

5. **Phase 5: Production Deployment** (Weeks 11-12)
   - Gradual rollout by data type
   - Monitor for issues
   - Train operational staff

### Success Metrics

- **Compliance Rate:** >95% adherence to retention policies
- **Storage Cost Reduction:** 30% reduction in active storage costs
- **Automation Coverage:** 90% of data managed by automated systems
- **Legal Hold Management:** 100% compliance with hold procedures
- **Destruction Verification:** 100% verified destruction for completed deletions

---

**Compliance Contacts:**
- Data Protection Officer: +1-555-0501
- Compliance Manager: +1-555-0502
- Legal Counsel: +1-555-0503
- Information Security: +1-555-0504

**Document Control:**
- Version: 1.0
- Last Review: 2025-10-30
- Next Review: 2026-10-30
- Owner: Data Governance Team