# KMS/HSM Security Configuration Guide

## Overview

This guide provides comprehensive instructions for configuring Key Management Service (KMS) and Hardware Security Module (HSM) integration for the SOVR platform, ensuring enterprise-grade security for cryptographic operations and sensitive data protection.

## Security Architecture

### KMS/HSM Integration Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                     Security Layer Architecture                     │
├─────────────────────────────────────────────────────────────────────┤
│  Application Layer                                                 │
│  ├─ API Gateway (JWT signing/verification)                        │
│  ├─ Account Service (User data encryption)                        │
│  ├─ Wallet Service (Private key management)                       │
│  ├─ Transaction Service (Transaction signing)                     │
│  └─ Compliance Service (Audit log encryption)                     │
├─────────────────────────────────────────────────────────────────────┤
│  KMS/HSM Abstraction Layer                                         │
│  ├─ AWS KMS (Primary - CloudHSM backup)                           │
│  ├─ CloudHSM (High-security operations)                           │
│  ├─ Azure Key Vault (Multi-cloud support)                         │
│  └─ HashiCorp Vault (Development/Testing)                         │
├─────────────────────────────────────────────────────────────────────┤
│  Key Management Operations                                         │
│  ├─ Key Generation (RSA 4096, ECDSA P-384)                       │
│  ├─ Key Rotation (Automated, policy-based)                        │
│  ├─ Key Derivation (PBKDF2, Argon2)                              │
│  ├─ Key Storage (Encrypted at rest)                              │
│  └─ Key Recovery (Multi-party approval)                           │
├─────────────────────────────────────────────────────────────────────┤
│  Cryptographic Operations                                          │
│  ├─ Digital Signatures (JWT, transactions)                       │
│  ├─ Data Encryption (AES-256-GCM)                                │
│  ├─ Key Exchange (ECDH, Diffie-Hellman)                          │
│  ├─ Hash Functions (SHA-256, SHA-3)                              │
│  └─ MAC Generation (HMAC-SHA256)                                 │
└─────────────────────────────────────────────────────────────────────┘
```

## Prerequisites

### Required Tools

```bash
# Install AWS CLI
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip && sudo ./aws/install

# Install OpenSSL
sudo apt-get update && sudo apt-get install -y openssl

# Install CloudHSM tools (if using)
sudo apt-get install -y libcloudhsm-client cloudhsm-utils

# Install Vault (for development/testing)
wget https://releases.hashicorp.com/vault/1.15.0/vault_1.15.0_linux_amd64.zip
unzip vault_1.15.0_linux_amd64.zip && sudo mv vault /usr/local/bin/

# Install additional security tools
sudo apt-get install -y \
  entrust-certificate-toolkit \
  softhsm2 \
  pkcs11-tools
```

### Access Requirements

- [ ] AWS account with KMS permissions
- [ ] CloudHSM cluster access (if applicable)
- [ ] Azure subscription (if using Azure Key Vault)
- [ ] Vault deployment access (for development)
- [ ] IAM roles and policies configured
- [ ] Security team approval

## AWS KMS Configuration

### 1. Create KMS Keys

#### Customer Managed Key (CMK) for Application Data

```bash
#!/bin/bash
# create-kms-keys.sh

set -e

ENVIRONMENT=${1:-"production"}
AWS_REGION=${2:-"us-east-1"}

echo "Creating KMS keys for $ENVIRONMENT environment..."

# Application Data Encryption Key
aws kms create-key \
  --description "SOVR $ENVIRONMENT - Application Data Encryption" \
  --key-usage ENCRYPT_DECRYPT \
  --origin AWS_KMS \
  --tags Key=Environment,Value=$ENVIRONMENT Key=Application,Value=sovr Key=Type,Value=data-encryption \
  --region $AWS_REGION

# Store Key ID
APP_DATA_KEY_ID=$(aws kms create-key \
  --description "SOVR $ENVIRONMENT - Application Data Encryption" \
  --key-usage ENCRYPT_DECRYPT \
  --origin AWS_KMS \
  --tags Key=Environment,Value=$ENVIRONMENT Key=Application,Value=sovr Key=Type,Value=data-encryption \
  --region $AWS_REGION --query 'KeyMetadata.KeyId' --output text)

echo "Application Data Key ID: $APP_DATA_KEY_ID"

# JWT Signing Key
aws kms create-key \
  --description "SOVR $ENVIRONMENT - JWT Token Signing" \
  --key-usage SIGN_VERIFY \
  --origin AWS_KMS \
  --customer-master-key-spec RSA_4096 \
  --tags Key=Environment,Value=$ENVIRONMENT Key=Application,Value=sovr Key=Type,Value=jwt-signing \
  --region $AWS_REGION

JWT_SIGNING_KEY_ID=$(aws kms create-key \
  --description "SOVR $ENVIRONMENT - JWT Token Signing" \
  --key-usage SIGN_VERIFY \
  --origin AWS_KMS \
  --customer-master-key-spec RSA_4096 \
  --tags Key=Environment,Value=$ENVIRONMENT Key=Application,Value=sovr Key=Type,Value=jwt-signing \
  --region $AWS_REGION --query 'KeyMetadata.KeyId' --output text)

echo "JWT Signing Key ID: $JWT_SIGNING_KEY_ID"

# Transaction Signing Key
aws kms create-key \
  --description "SOVR $ENVIRONMENT - Transaction Signing" \
  --key-usage SIGN_VERIFY \
  --origin AWS_KMS \
  --customer-master-key-spec EC_NIST_P384 \
  --tags Key=Environment,Value=$ENVIRONMENT Key=Application,Value=sovr Key=Type,Value=transaction-signing \
  --region $AWS_REGION

TX_SIGNING_KEY_ID=$(aws kms create-key \
  --description "SOVR $ENVIRONMENT - Transaction Signing" \
  --key-usage SIGN_VERIFY \
  --origin AWS_KMS \
  --customer-master-key-spec EC_NIST_P384 \
  --tags Key=Environment,Value=$ENVIRONMENT Key=Application,Value=sovr Key=Type,Value=transaction-signing \
  --region $AWS_REGION --query 'KeyMetadata.KeyId' --output text)

echo "Transaction Signing Key ID: $TX_SIGNING_KEY_ID"

# Database Encryption Key
aws kms create-key \
  --description "SOVR $ENVIRONMENT - Database Encryption" \
  --key-usage ENCRYPT_DECRYPT \
  --origin AWS_KMS \
  --tags Key=Environment,Value=$ENVIRONMENT Key=Application,Value=sovr Key=Type,Value=database-encryption \
  --region $AWS_REGION

DB_ENCRYPTION_KEY_ID=$(aws kms create-key \
  --description "SOVR $ENVIRONMENT - Database Encryption" \
  --key-usage ENCRYPT_DECRYPT \
  --origin AWS_KMS \
  --tags Key=Environment,Value=$ENVIRONMENT Key=Application,Value=sovr Key=Type,Value=database-encryption \
  --region $AWS_REGION --query 'KeyMetadata.KeyId' --output text)

echo "Database Encryption Key ID: $DB_ENCRYPTION_KEY_ID"

# Save key IDs to file
cat <<EOF > kms-keys-$ENVIRONMENT.txt
APP_DATA_KEY_ID=$APP_DATA_KEY_ID
JWT_SIGNING_KEY_ID=$JWT_SIGNING_KEY_ID
TX_SIGNING_KEY_ID=$TX_SIGNING_KEY_ID
DB_ENCRYPTION_KEY_ID=$DB_ENCRYPTION_KEY_ID
EOF

echo "Key IDs saved to kms-keys-$ENVIRONMENT.txt"
```

#### Key Aliases

```bash
# Create aliases for easier reference
aws kms create-alias \
  --alias-name alias/sovr-$ENVIRONMENT-app-data \
  --target-key-id $APP_DATA_KEY_ID

aws kms create-alias \
  --alias-name alias/sovr-$ENVIRONMENT-jwt-signing \
  --target-key-id $JWT_SIGNING_KEY_ID

aws kms create-alias \
  --alias-name alias/sovr-$ENVIRONMENT-tx-signing \
  --target-key-id $TX_SIGNING_KEY_ID

aws kms create-alias \
  --alias-name alias/sovr-$ENVIRONMENT-db-encryption \
  --target-key-id $DB_ENCRYPTION_KEY_ID
```

### 2. IAM Policies

#### KMS Key Policy

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "Enable IAM User Permissions",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::123456789:root"
      },
      "Action": "kms:*",
      "Resource": "*"
    },
    {
      "Sid": "Allow access for Key Administrators",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::123456789:role/sovr-kms-admin"
      },
      "Action": [
        "kms:Create*",
        "kms:Describe*",
        "kms:Enable*",
        "kms:List*",
        "kms:Put*",
        "kms:Update*",
        "kms:Revoke*",
        "kms:Disable*",
        "kms:Get*",
        "kms:Delete*",
        "kms:TagResource",
        "kms:UntagResource",
        "kms:ScheduleKeyDeletion",
        "kms:CancelKeyDeletion"
      ],
      "Resource": "*"
    },
    {
      "Sid": "Allow use of the key for applications",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::123456789:role/sovr-application"
      },
      "Action": [
        "kms:Encrypt",
        "kms:Decrypt",
        "kms:ReEncrypt*",
        "kms:GenerateDataKey*",
        "kms:DescribeKey"
      ],
      "Resource": "*"
    },
    {
      "Sid": "Allow attachment of persistent resources",
      "Effect": "Allow",
      "Principal": {
        "AWS": "arn:aws:iam::123456789:role/sovr-application"
      },
      "Action": [
        "kms:CreateGrant",
        "kms:ListGrants",
        kms:RevokeGrant"
      ],
      "Resource": "*",
      "Condition": {
        "Bool": {
          "kms:GrantIsForAWSResource": "true"
        }
      }
    }
  ]
}
```

#### Application IAM Role

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "kms:Encrypt",
        "kms:Decrypt",
        "kms:ReEncrypt*",
        "kms:GenerateDataKey*",
        "kms:DescribeKey"
      ],
      "Resource": [
        "arn:aws:kms:us-east-1:123456789:key/*",
        "arn:aws:kms:us-east-1:123456789:alias/sovr-*-app-data",
        "arn:aws:kms:us-east-1:123456789:alias/sovr-*-jwt-signing",
        "arn:aws:kms:us-east-1:123456789:alias/sovr-*-tx-signing",
        "arn:aws:kms:us-east-1:123456789:alias/sovr-*-db-encryption"
      ]
    },
    {
      "Effect": "Allow",
      "Action": [
        "kms:CreateGrant",
        "kms:ListGrants",
        "kms:RevokeGrant"
      ],
      "Resource": "arn:aws:kms:us-east-1:123456789:key/*"
    }
  ]
}
```

### 3. CloudHSM Integration

#### CloudHSM Cluster Setup

```bash
#!/bin/bash
# setup-cloudhsm.sh

set -e

ENVIRONMENT=${1:-"production"}
AWS_REGION=${2:-"us-east-1"}

echo "Setting up CloudHSM cluster for $ENVIRONMENT..."

# Create CloudHSM cluster
aws cloudhsmv2 create-cluster \
  --hsm-type hsm1.medium \
  --subnet-ids subnet-1234567890abcdef0 subnet-1234567890abcdef1 \
  --tag Environment=$ENVIRONMENT Application=sovr \
  --region $AWS_REGION

CLUSTER_ID=$(aws cloudhsmv2 describe-clusters \
  --query 'Clusters[?TagList[?Key==`Environment`&&Value==`'$ENVIRONMENT'`]].ClusterId' \
  --output text --region $AWS_REGION)

echo "CloudHSM Cluster ID: $CLUSTER_ID"

# Initialize cluster
aws cloudhsmv2 initialize-cluster \
  --cluster-id $CLUSTER_ID \
  --external-token-token-file /tmp/token.txt \
  --region $AWS_REGION

# Store initialization token
TOKEN=$(cat /tmp/token.txt)

# Create HSM instances
aws cloudhsmv2 create-hsm \
  --cluster-id $CLUSTER_ID \
  --availability-zone $AWS_REGION \
  --region $AWS_REGION

# Wait for HSM to be active
aws cloudhsmv2 wait cluster-active \
  --cluster-id $CLUSTER_ID \
  --region $AWS_REGION

# Configure cluster
cat > configure-cluster.sh << EOF
#!/bin/bash
export AWS_DEFAULT_REGION=$AWS_REGION
export HSM_ENDPOINT=\$(aws cloudhsmv2 describe-clusters \
  --cluster-id $CLUSTER_ID \
  --query 'Clusters[0].HsmIpAddress' \
  --output text)

export HSM_USER=admin
export HSM_PASSWORD="password"
export HSM_PARTITION=PARTITION1

# Initialize cluster
cloudhsm_mgmt_util --initialize-cluster

# Create crypto user
cloudhsm_mgmt_util --user-name \$HSM_USER \
  --user-type admin --password \$HSM_PASSWORD \
  --role crypto-user

# Create application keys
cloudhsm_mgmt_util --user-name \$HSM_USER --password \$HSM_PASSWORD << EOL
key、银generate -key-spec RSA -modulus 4096 -label jwt-signing-key
key、银generate -key-spec EC -secp384r1 -label tx-signing-key
key、银generate -key-spec AES -key-len 256 -label data-encryption-key
EOL

# Save keys
key、银export -label jwt-signing-key -out jwt-signing-key.pub
key、银export -label tx-signing-key -out tx-signing-key.pub

chmod 600 jwt-signing-key tx-signing-key
EOF

chmod +x configure-cluster.sh
```

#### CloudHSM Application Integration

```typescript
// cloudhsm-client.ts
import { CloudHSMClient } from '@aws-sdk/client-cloudhsmv2';
import { HsmClient } from './hsm-client';
import crypto from 'crypto';

export class CloudHSMService {
  private hsmClient: HsmClient;
  private clusterId: string;
  private region: string;

  constructor(config: {
    clusterId: string;
    region: string;
    hsmEndpoint: string;
  }) {
    this.clusterId = config.clusterId;
    this.region = config.region;
    this.hsmClient = new HsmClient(config.hsmEndpoint);
  }

  /**
   * Generate RSA key pair in HSM
   */
  async generateRSAKey(modulusLength: number = 4096): Promise<{
    publicKey: string;
    keyId: string;
  }> {
    try {
      const response = await this.hsmClient.generateRSAKey(modulusLength);
      return {
        publicKey: response.publicKey,
        keyId: response.keyId,
      };
    } catch (error) {
      console.error('Error generating RSA key in HSM:', error);
      throw error;
    }
  }

  /**
   * Sign data using HSM
   */
  async signData(
    data: Buffer | string,
    keyId: string,
    algorithm: 'RSA-SHA256' | 'ECDSA-SHA384' = 'RSA-SHA256'
  ): Promise<Buffer> {
    try {
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
      
      const response = await this.hsmClient.sign({
        keyId,
        data: buffer.toString('base64'),
        algorithm,
      });

      return Buffer.from(response.signature, 'base64');
    } catch (error) {
      console.error('Error signing data in HSM:', error);
      throw error;
    }
  }

  /**
   * Encrypt data using HSM
   */
  async encryptData(
    data: Buffer | string,
    keyId: string
  ): Promise<{ ciphertext: Buffer; iv: Buffer; authTag: Buffer }> {
    try {
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
      const iv = crypto.randomBytes(12); // GCM IV length

      const response = await this.hsmClient.encrypt({
        keyId,
        data: buffer.toString('base64'),
        iv: iv.toString('base64'),
        algorithm: 'AES-GCM',
      });

      return {
        ciphertext: Buffer.from(response.ciphertext, 'base64'),
        iv,
        authTag: Buffer.from(response.authTag, 'base64'),
      };
    } catch (error) {
      console.error('Error encrypting data in HSM:', error);
      throw error;
    }
  }
}
```

### 4. Multi-Cloud Key Vault Integration

#### Azure Key Vault

```typescript
// azure-key-vault.ts
import { SecretClient } from '@azure/keyvault-secrets';
import { KeyClient } from '@azure/keyvault-keys';
import { DefaultAzureCredential } from '@azure/identity';

export class AzureKeyVaultService {
  private secretClient: SecretClient;
  private keyClient: KeyClient;
  private vaultUrl: string;

  constructor(vaultUrl: string) {
    this.vaultUrl = vaultUrl;
    const credential = new DefaultAzureCredential();
    
    this.secretClient = new SecretClient(vaultUrl, credential);
    this.keyClient = new KeyClient(vaultUrl, credential);
  }

  /**
   * Store secret in Key Vault
   */
  async storeSecret(
    secretName: string,
    secretValue: string,
    tags: Record<string, string> = {}
  ): Promise<void> {
    try {
      await this.secretClient.setSecret(secretName, secretValue, {
        tags,
        contentType: 'application/json',
      });
    } catch (error) {
      console.error(`Error storing secret ${secretName} in Key Vault:`, error);
      throw error;
    }
  }

  /**
   * Retrieve secret from Key Vault
   */
  async retrieveSecret(secretName: string): Promise<string> {
    try {
      const secret = await this.secretClient.getSecret(secretName);
      return secret.value!;
    } catch (error) {
      console.error(`Error retrieving secret ${secretName} from Key Vault:`, error);
      throw error;
    }
  }

  /**
   * Generate key in Key Vault
   */
  async generateKey(
    keyName: string,
    keyType: 'RSA' | 'EC' | 'oct',
    keySize?: number,
    curve?: string
  ): Promise<void> {
    try {
      await this.keyClient.createKey(keyName, keyType, {
        keySize,
        curve,
        keyOps: ['sign', 'verify', 'encrypt', 'decrypt'],
      });
    } catch (error) {
      console.error(`Error generating key ${keyName} in Key Vault:`, error);
      throw error;
    }
  }

  /**
   * Sign using Key Vault key
   */
  async signWithKey(
    keyName: string,
    algorithm: 'RS256' | 'ES256' | 'ES384' | 'ES512',
    data: Buffer
  ): Promise<Buffer> {
    try {
      const key = await this.keyClient.getKey(keyName);
      const cryptoKey = await this.keyClient.getCryptoKey(keyName);

      const signature = await cryptoKey.sign(algorithm, data);
      return Buffer.from(signature);
    } catch (error) {
      console.error(`Error signing with key ${keyName} in Key Vault:`, error);
      throw error;
    }
  }
}
```

#### HashiCorp Vault (Development/Testing)

```typescript
// vault-service.ts
import { Client } from 'vault';

export class VaultService {
  private client: Client;
  private mountPath: string;

  constructor(config: {
    address: string;
    token: string;
    mountPath?: string;
  }) {
    this.client = new Client({
      apiVersion: 'v1',
      endpoint: config.address,
      token: config.token,
    });
    this.mountPath = config.mountPath || 'secret';
  }

  /**
   * Store encrypted secret
   */
  async storeSecret(
    secretPath: string,
    secret: Record<string, any>
  ): Promise<void> {
    try {
      await this.client.write(`${this.mountPath}/${secretPath}`, secret);
    } catch (error) {
      console.error(`Error storing secret in Vault:`, error);
      throw error;
    }
  }

  /**
   * Retrieve secret
   */
  async retrieveSecret(secretPath: string): Promise<Record<string, any>> {
    try {
      const result = await this.client.read(`${this.mountPath}/${secretPath}`);
      return result?.data || {};
    } catch (error) {
      console.error(`Error retrieving secret from Vault:`, error);
      throw error;
    }
  }

  /**
   * Generate transit encryption key
   */
  async generateTransitKey(keyName: string): Promise<void> {
    try {
      await this.client.write(`transit/keys/${keyName}`, {
        type: 'aes256-gcm96',
      });
    } catch (error) {
      console.error(`Error generating transit key:`, error);
      throw error;
    }
  }

  /**
   * Encrypt using transit engine
   */
  async encryptTransit(
    keyName: string,
    plaintext: Buffer | string
  ): Promise<string> {
    try {
      const buffer = Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext);
      const result = await this.client.write(`transit/encrypt/${keyName}`, {
        plaintext: buffer.toString('base64'),
      });
      return result.data.ciphertext;
    } catch (error) {
      console.error(`Error encrypting with transit key:`, error);
      throw error;
    }
  }

  /**
   * Decrypt using transit engine
   */
  async decryptTransit(
    keyName: string,
    ciphertext: string
  ): Promise<Buffer> {
    try {
      const result = await this.client.write(`transit/decrypt/${keyName}`, {
        ciphertext,
      });
      return Buffer.from(result.data.plaintext, 'base64');
    } catch (error) {
      console.error(`Error decrypting with transit key:`, error);
      throw error;
    }
  }
}
```

## Application Integration

### 1. JWT Service with KMS

```typescript
// jwt-service.ts
import { KMSClient, SignCommand } from '@aws-sdk/client-kms';
import { SignJWT, jwtVerify, JWTPayload } from 'jose';

export class JWTService {
  private kmsClient: KMSClient;
  private keyId: string;
  private algorithm: string;

  constructor(config: {
    region: string;
    keyId: string;
    algorithm?: string;
  }) {
    this.kmsClient = new KMSClient({ region: config.region });
    this.keyId = config.keyId;
    this.algorithm = config.algorithm || 'RS256';
  }

  /**
   * Sign JWT using KMS
   */
  async sign(payload: JWTPayload, options?: {
    expiresIn?: string;
    subject?: string;
    audience?: string;
  }): Promise<string> {
    try {
      // Get public key from KMS
      const { PublicKey } = await this.kmsClient.send(new GetPublicKeyCommand({
        KeyId: this.keyId,
      }));

      if (!PublicKey) {
        throw new Error('Failed to retrieve public key from KMS');
      }

      // Create JWK from public key
      const jwk = this.createJWK(PublicKey);

      // Get private key for signing
      const { PrivateKey } = await this.kmsClient.send(new GetPrivateKeyCommand({
        KeyId: this.keyId,
      }));

      // Import private key
      const privateKey = await crypto.subtle.importKey(
        'pkcs8',
        Buffer.from(PrivateKey!, 'base64'),
        {
          name: 'RSASSA-PKCS1-v1_5',
          hash: 'SHA-256',
        },
        false,
        ['sign']
      );

      // Sign JWT
      const token = await new SignJWT(payload)
        .setProtectedHeader({ alg: this.algorithm, kid: this.keyId })
        .setIssuedAt()
        .setExpirationTime(options?.expiresIn || '1h')
        .setSubject(options?.subject)
        .setAudience(options?.audience)
        .sign(privateKey);

      return token;
    } catch (error) {
      console.error('Error signing JWT with KMS:', error);
      throw error;
    }
  }

  /**
   * Verify JWT
   */
  async verify(token: string): Promise<JWTPayload> {
    try {
      // Get public key from KMS
      const { PublicKey } = await this.kmsClient.send(new GetPublicKeyCommand({
        KeyId: this.keyId,
      }));

      if (!PublicKey) {
        throw new Error('Failed to retrieve public key from KMS');
      }

      // Import public key
      const publicKey = await crypto.subtle.importKey(
        'spki',
        Buffer.from(PublicKey, 'base64'),
        {
          name: 'RSASSA-PKCS1-v1_5',
          hash: 'SHA-256',
        },
        false,
        ['verify']
      );

      // Verify JWT
      const { payload } = await jwtVerify(token, publicKey, {
        algorithms: [this.algorithm],
      });

      return payload;
    } catch (error) {
      console.error('Error verifying JWT with KMS:', error);
      throw error;
    }
  }

  private createJWK(publicKey: Uint8Array): JsonWebKey {
    // Convert SPKI to JWK format
    // Implementation depends on key format
    throw new Error('JWK conversion not implemented');
  }
}
```

### 2. Data Encryption Service

```typescript
// encryption-service.ts
import { KMSClient, EncryptCommand, DecryptCommand } from '@aws-sdk/client-kms';

export class EncryptionService {
  private kmsClient: KMSClient;
  private keyId: string;

  constructor(config: {
    region: string;
    keyId: string;
  }) {
    this.kmsClient = new KMSClient({ region: config.region });
    this.keyId = config.keyId;
  }

  /**
   * Encrypt data using KMS
   */
  async encrypt(data: Buffer | string, context?: Record<string, string>): Promise<string> {
    try {
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);

      const command = new EncryptCommand({
        KeyId: this.keyId,
        Plaintext: buffer,
        EncryptionContext: context,
      });

      const response = await this.kmsClient.send(command);
      return response.CiphertextBlob!.toString('base64');
    } catch (error) {
      console.error('Error encrypting data with KMS:', error);
      throw error;
    }
  }

  /**
   * Decrypt data using KMS
   */
  async decrypt(
    ciphertext: string,
    context?: Record<string, string>
  ): Promise<Buffer> {
    try {
      const command = new DecryptCommand({
        CiphertextBlob: Buffer.from(ciphertext, 'base64'),
        EncryptionContext: context,
      });

      const response = await this.kmsClient.send(command);
      return Buffer.from(response.Plaintext!);
    } catch (error) {
      console.error('Error decrypting data with KMS:', error);
      throw error;
    }
  }

  /**
   * Generate data key for envelope encryption
   */
  async generateDataKey(
    keySpec: 'AES_256' | 'AES_128' = 'AES_256'
  ): Promise<{
    plaintextKey: string;
    encryptedKey: string;
  }> {
    try {
      const command = new GenerateDataKeyCommand({
        KeyId: this.keyId,
        KeySpec: keySpec,
      });

      const response = await this.kmsClient.send(command);
      return {
        plaintextKey: response.Plaintext!.toString('base64'),
        encryptedKey: response.CiphertextBlob!.toString('base64'),
      };
    } catch (error) {
      console.error('Error generating data key with KMS:', error);
      throw error;
    }
  }
}
```

### 3. Transaction Signing Service

```typescript
// transaction-signing-service.ts
import { KMSClient, SignCommand } from '@aws-sdk/client-kms';

export class TransactionSigningService {
  private kmsClient: KMSClient;
  private keyId: string;

  constructor(config: {
    region: string;
    keyId: string;
  }) {
    this.kmsClient = new KMSClient({ region: config.region });
    this.keyId = config.keyId;
  }

  /**
   * Sign transaction using KMS ECDSA
   */
  async signTransaction(transaction: {
    from: string;
    to: string;
    value: string;
    gasPrice: string;
    gasLimit: string;
    nonce: number;
    data?: string;
  }): Promise<{ r: string; s: string; v: string }> {
    try {
      // Create transaction hash
      const transactionHash = this.createTransactionHash(transaction);

      const command = new SignCommand({
        KeyId: this.keyId,
        Message: Buffer.from(transactionHash, 'hex'),
        SigningAlgorithm: 'ECDSA_SHA_384',
        MessageType: 'RAW',
      });

      const response = await this.kmsClient.send(command);
      const signature = Buffer.from(response.Signature!);

      // Parse signature (r, s, v)
      const r = signature.slice(0, 48).toString('hex');
      const s = signature.slice(48, 96).toString('hex');
      const v = this.calculateV(signature.slice(96));

      return { r, s, v };
    } catch (error) {
      console.error('Error signing transaction with KMS:', error);
      throw error;
    }
  }

  /**
   * Verify transaction signature
   */
  async verifyTransaction(
    transaction: any,
    signature: { r: string; s: string; v: string }
  ): Promise<boolean> {
    try {
      const transactionHash = this.createTransactionHash(transaction);
      const fullSignature = Buffer.from(signature.r + signature.s + signature.v, 'hex');

      // Verify using KMS
      const command = new VerifyCommand({
        KeyId: this.keyId,
        Message: Buffer.from(transactionHash, 'hex'),
        Signature: fullSignature,
        SigningAlgorithm: 'ECDSA_SHA_384',
        MessageType: 'RAW',
      });

      const response = await this.kmsClient.send(command);
      return response.SignatureValid!;
    } catch (error) {
      console.error('Error verifying transaction signature:', error);
      return false;
    }
  }

  private createTransactionHash(transaction: any): string {
    // Create RLP-encoded transaction hash
    // Implementation depends on blockchain
    const rlp = require('rlp');
    const keccak256 = require('keccak256');

    const encoded = rlp.encode([
      transaction.nonce,
      transaction.gasPrice,
      transaction.gasLimit,
      transaction.to,
      transaction.value,
      transaction.data,
      transaction.v,
      transaction.r,
      transaction.s,
    ]);

    return keccak256(encoded).toString('hex');
  }

  private calculateV(parityByte: Buffer): string {
    // Calculate V value for signature
    const v = parityByte[0] + 27;
    return v.toString(16);
  }
}
```

## Key Rotation and Management

### 1. Automated Key Rotation

```typescript
// key-rotation-service.ts
import { KMSClient, GenerateRandomCommand } from '@aws-sdk/client-kms';

export class KeyRotationService {
  private kmsClient: KMSClient;
  private rotationPeriod: number; // days

  constructor(config: {
    region: string;
    rotationPeriod?: number;
  }) {
    this.kmsClient = new KMSClient({ region: config.region });
    this.rotationPeriod = config.rotationPeriod || 365;
  }

  /**
   * Rotate keys for all SOVR applications
   */
  async rotateAllKeys(): Promise<void> {
    const keys = [
      'alias/sovr-production-app-data',
      'alias/sovr-production-jwt-signing',
      'alias/sovr-production-tx-signing',
      'alias/sovr-production-db-encryption',
    ];

    for (const keyAlias of keys) {
      await this.rotateKey(keyAlias);
    }
  }

  /**
   * Rotate specific key
   */
  async rotateKey(keyAlias: string): Promise<void> {
    try {
      console.log(`Rotating key: ${keyAlias}`);

      // Create new key version
      const keyId = await this.getKeyIdFromAlias(keyAlias);
      
      // Generate new key material
      await this.kmsClient.send(new DisableKeyCommand({ KeyId: keyId }));
      
      // Create key rotation schedule (if not already set)
      await this.kmsClient.send(new PutKeyPolicyCommand({
        KeyId: keyId,
        PolicyName = 'default',
        Policy = JSON.stringify({
          Version: '2012-10-17',
          Statement: [{
            Sid: 'Enable key rotation',
            Effect: 'Allow',
            Principal: { AWS: '*' },
            Action: 'kms:GenerateRandom',
            Resource: '*'
          }]
        })
      }));

      console.log(`Key rotation initiated for: ${keyAlias}`);
    } catch (error) {
      console.error(`Error rotating key ${keyAlias}:`, error);
      throw error;
    }
  }

  /**
   * Schedule rotation
   */
  async scheduleRotation(keyAlias: string): Promise<void> {
    try {
      const keyId = await this.getKeyIdFromAlias(keyAlias);

      await this.kmsClient.send(new EnableKeyRotationCommand({
        KeyId: keyId,
      }));

      console.log(`Rotation scheduled for: ${keyAlias}`);
    } catch (error) {
      console.error(`Error scheduling rotation for ${keyAlias}:`, error);
      throw error;
    }
  }

  private async getKeyIdFromAlias(aliasName: string): Promise<string> {
    const command = new ListAliasesCommand({
      AliasName: aliasName,
    });

    const response = await this.kmsClient.send(command);
    
    if (!response.Aliases?.[0]?.TargetKeyId) {
      throw new Error(`Key alias ${aliasName} not found`);
    }

    return response.Aliases[0].TargetKeyId!;
  }
}
```

### 2. Key Lifecycle Management

```yaml
# key-lifecycle-cronjob.yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: key-rotation-service
  namespace: sovr-prod
spec:
  schedule: "0 0 1 * *"  # Monthly rotation
  jobTemplate:
    spec:
      template:
        spec:
          serviceAccountName: kms-service-account
          containers:
          - name: key-rotation
            image: sovr/key-rotation:latest
            env:
            - name: AWS_REGION
              value: "us-east-1"
            - name: ROTATION_ENABLED_KEYS
              value: "app-data,jwt-signing,tx-signing,db-encryption"
            - name: DRY_RUN
              value: "false"
          restartPolicy: OnFailure
```

## Security Best Practices

### 1. Access Control

- **Principle of Least Privilege**: Grant minimal necessary permissions
- **Multi-Factor Authentication**: Required for key management operations
- **Role Separation**: Separate duties between key administrators and users
- **Audit Logging**: Comprehensive logging of all KMS operations
- **Regular Reviews**: Periodic access reviews and key rotation

### 2. Key Storage and Protection

- **Encrypted Storage**: All keys encrypted at rest
- **Hardware Security**: Use CloudHSM for high-security operations
- **Key Versioning**: Maintain version history for rollback capability
- **Backup Strategy**: Secure backup of key materials
- **Access Monitoring**: Real-time monitoring of key usage

### 3. Application Security

- **Secure Communication**: All KMS communication over TLS
- **Error Handling**: No sensitive data in error messages
- **Logging**: No key material in application logs
- **Resource Limits**: CPU/memory limits on KMS clients
- **Timeout Configuration**: Proper timeout settings

### 4. Compliance and Auditing

- **FIPS 140-2**: Use FIPS-validated algorithms
- **PCI DSS**: Compliance for payment data encryption
- **SOC 2**: Controls for security and availability
- **GDPR**: Data protection requirements
- **Audit Trails**: Immutable audit logs

## Monitoring and Alerting

### KMS Monitoring Configuration

```yaml
# kms-monitoring.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: kms-monitoring-config
data:
  prometheus.yml: |
    scrape_configs:
    - job_name: 'kms-exporter'
      static_configs:
      - targets: ['kms-exporter:8080']
      metrics_path: /metrics
      scrape_interval: 30s

  alert-rules.yml: |
    groups:
    - name: kms-alerts
      rules:
      - alert: KMSKeyRotationDue
        expr: (kms_key_expiry_timestamp - time()) / 86400 < 30
        for: 1h
        labels:
          severity: warning
        annotations:
          summary: "KMS key rotation due in {{ $value }} days"

      - alert: KMSHighUsage
        expr: rate(kms_request_count[5m]) > 1000
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "High KMS usage detected"

      - alert: KMSFailedOperations
        expr: rate(kms_operation_errors[5m]) > 0.01
        for: 2m
        labels:
          severity: critical
        annotations:
          summary: "High KMS operation failure rate"
```

### Security Dashboard

```typescript
// kms-dashboard.ts
import { CloudWatchClient, GetMetricDataCommand } from '@aws-sdk/client-cloudwatch';

export class KMSDashboard {
  private cloudWatch: CloudWatchClient;

  constructor(region: string) {
    this.cloudWatch = new CloudWatchClient({ region });
  }

  /**
   * Get KMS usage metrics
   */
  async getUsageMetrics(startTime: Date, endTime: Date): Promise<{
    requestCount: number;
    errorCount: number;
    averageLatency: number;
  }> {
    const command = new GetMetricDataCommand({
      StartTime: startTime,
      EndTime: endTime,
      MetricDataQueries: [
        {
          Id: 'm1',
          MetricStat: {
            Metric: {
              Namespace: 'AWS/KMS',
              MetricName: 'RequestCount',
            },
            Period: 300,
            Stat: 'Sum',
          },
          ReturnData: true,
        },
        {
          Id: 'm2',
          MetricStat: {
            Metric: {
              Namespace: 'AWS/KMS',
              MetricName: 'ErrorCount',
            },
            Period: 300,
            Stat: 'Sum',
          },
          ReturnData: true,
        },
        {
          Id: 'm3',
          MetricStat: {
            Metric: {
              Namespace: 'AWS/KMS',
              MetricName: 'Latency',
            },
            Period: 300,
            Stat: 'Average',
          },
          ReturnData: true,
        },
      ],
    });

    const response = await this.cloudWatch.send(command);
    
    return {
      requestCount: response.MetricDataResults![0].Values!.reduce((a, b) => a + b, 0),
      errorCount: response.MetricDataResults![1].Values!.reduce((a, b) => a + b, 0),
      averageLatency: response.MetricDataResults![2].Values!.reduce((a, b) => a + b, 0) / 
        (response.MetricDataResults![2].Values!.length || 1),
    };
  }
}
```

## Troubleshooting

### Common Issues

#### KMS Access Denied

```bash
# Check IAM permissions
aws iam simulate-principal-policy \
  --policy-source-arn arn:aws:iam::123456789:role/sovr-application \
  --action-names kms:Decrypt \
  --resource-arns arn:aws:kms:us-east-1:123456789:key/*

# Check key policy
aws kms get-key-policy --key-id $KEY_ID --policy-name default --query Policy --output text

# Enable CloudTrail logging
aws cloudtrail create-trail --name sovr-kms-audit \
  --s3-bucket-name sovr-cloudtrail-logs \
  --include-global-service-events
```

#### Key Rotation Failures

```bash
# Check key status
aws kms describe-key --key-id $KEY_ID

# Check rotation status
aws kms get-key-rotation-status --key-id $KEY_ID

# Enable rotation if disabled
aws kms enable-key-rotation --key-id $KEY_ID

# Manually rotate key
aws kms generate-random --number-of-bytes 256
```

#### Performance Issues

```bash
# Check CloudWatch metrics
aws cloudwatch get-metric-statistics \
  --namespace AWS/KMS \
  --metric-name RequestCount \
  --dimensions Name=KeyId,Value=$KEY_ID \
  --start-time $(date -d '1 hour ago' -u +%Y-%m-%dT%H:%M:%S) \
  --end-time $(date -u +%Y-%m-%dT%H:%M:%S) \
  --period 300 \
  --statistics Sum

# Check service quotas
aws service-quotas get-service-quota --service-code kms --quota-code L-F9E4C5F3
```

---

*Last Updated: October 30, 2025*
*Version: 1.0.0*
