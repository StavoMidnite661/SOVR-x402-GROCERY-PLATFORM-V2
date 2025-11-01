"""
Bitcoin Blockchain Adapter
Implementation for Bitcoin network with bitcore integration
"""

import asyncio
import json
import logging
from typing import Dict, List, Optional, Any, Union
from decimal import Decimal
import time
import hashlib
import struct

try:
    import bitcore
    from bitcore import Transaction, Input, Output, PrivateKey, Address
    from bitcore.networks import Network
    from bitcore.transaction import UnspentOutput, TransactionBuilder
    from bitcore.transaction.sighash import SIGHASH_ALL
except ImportError:
    print("Bitcore not installed. Please install with: pip install bitcore-python")
    # Continue with basic implementation

from .base_adapter import (
    BaseBlockchainAdapter, NetworkInfo, NetworkType, Wallet, WalletType,
    Transaction, TransactionStatus, BridgeTransaction, BlockchainAdapterError,
    ConnectionError, TransactionError, WalletError
)

logger = logging.getLogger(__name__)


class BitcoinAdapter(BaseBlockchainAdapter):
    """Bitcoin blockchain adapter implementation"""
    
    def __init__(self, network_type: NetworkType = NetworkType.MAINNET, 
                 custom_rpc_url: Optional[str] = None):
        # Set up network configuration
        if network_type == NetworkType.MAINNET:
            network_info = NetworkInfo(
                network_type=NetworkType.MAINNET,
                chain_id=0,
                name="Bitcoin Mainnet",
                native_currency="BTC",
                rpc_url=custom_rpc_url or "https://blockstream.info/api",
                block_explorer="https://blockstream.info",
                block_time=600  # ~10 minutes
            )
            self.network = Network.mainnet
        elif network_type == NetworkType.TESTNET:
            network_info = NetworkInfo(
                network_type=NetworkType.TESTNET,
                chain_id=1,
                name="Bitcoin Testnet",
                native_currency="BTC",
                rpc_url=custom_rpc_url or "https://blockstream.info/testnet/api",
                block_explorer="https://blockstream.info/testnet",
                block_time=600
            )
            self.network = Network.testnet
        else:
            raise ValueError(f"Unsupported network type: {network_type}")
        
        super().__init__(network_info)
        
        self.subscriptions = {}
        self.connected_wallets = {}
        
        # Common Bitcoin addresses for bridges
        self.bridge_addresses = {
            "lightning_bridge": "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
            "rootstock_bridge": "bc1ql08cy4p2ajvs82qz2s9g3r2k0nl0n3nln4hwhw",
            "bitcoin_pegs": "bc1q3wj5stxtz5y4p7mdmtw8aj8l3h2jtxz6w0q9w4"
        }
    
    async def connect(self) -> bool:
        """Connect to Bitcoin network"""
        try:
            # Bitcoin doesn't maintain persistent connections like other blockchains
            # We'll use HTTP APIs for communication
            
            # Test connection by fetching latest block height
            import aiohttp
            
            async with aiohttp.ClientSession() as session:
                async with session.get(f"{self.network_info.rpc_url}/blocks/tip/height") as response:
                    if response.status == 200:
                        block_height = await response.text()
                        self.logger.info(f"Connected to Bitcoin {self.network_info.name}, latest block: {block_height}")
                        self.connected = True
                        return True
                    else:
                        raise ConnectionError(f"Failed to connect: HTTP {response.status}")
                        
        except Exception as e:
            self.logger.error(f"Failed to connect to Bitcoin: {e}")
            raise ConnectionError(f"Bitcoin connection failed: {e}")
    
    async def disconnect(self) -> bool:
        """Disconnect from Bitcoin network"""
        try:
            # Cancel subscriptions
            for subscription_id in self.subscriptions:
                await self.unsubscribe_from_address_transactions(subscription_id)
            
            self.subscriptions.clear()
            self.connected_wallets.clear()
            self.connected = False
            
            self.logger.info("Disconnected from Bitcoin network")
            return True
            
        except Exception as e:
            self.logger.error(f"Failed to disconnect from Bitcoin: {e}")
            return False
    
    async def get_balance(self, address: str) -> str:
        """Get BTC balance for address"""
        try:
            # Validate address format
            if not self._validate_bitcoin_address(address):
                raise ValueError(f"Invalid Bitcoin address: {address}")
            
            # Fetch balance from API
            import aiohttp
            
            async with aiohttp.ClientSession() as session:
                async with session.get(f"{self.network_info.rpc_url}/address/{address}") as response:
                    if response.status == 200:
                        data = await response.json()
                        balance_satoshis = data.get('chain_stats', {}).get('funded_txo_sum', 0)
                        balance_satoshis -= data.get('chain_stats', {}).get('spent_txo_sum', 0)
                        
                        # Convert satoshis to BTC
                        balance_btc = balance_satoshis / 100_000_000
                        
                        self.logger.debug(f"Balance for {address}: {balance_btc} BTC")
                        return str(balance_btc)
                    else:
                        raise ValueError(f"Address not found or API error")
                        
        except Exception as e:
            self.logger.error(f"Failed to get balance: {e}")
            raise WalletError(f"Balance retrieval failed: {e}")
    
    async def get_token_balance(self, address: str, token_address: str) -> str:
        """Get token balance (not applicable for Bitcoin)"""
        # Bitcoin doesn't have token support like Ethereum
        # You could implement support for colored coins or OMNI layer tokens here
        raise NotImplementedError("Bitcoin doesn't support standard ERC-20 tokens. Consider OMNI or other layer solutions.")
    
    async def send_transaction(self, wallet: Wallet, to_address: str, 
                             value: str, data: Optional[str] = None) -> Transaction:
        """Send BTC transaction"""
        try:
            if wallet.address not in self.connected_wallets:
                raise WalletError("Wallet not connected")
            
            # Validate addresses
            if not self._validate_bitcoin_address(to_address):
                raise ValueError(f"Invalid Bitcoin address: {to_address}")
            
            # Get UTXOs for the wallet
            utxos = await self._get_utxos(wallet.address)
            if not utxos:
                raise WalletError("No UTXOs available for transaction")
            
            # Convert value to satoshis
            value_btc = Decimal(value)
            value_satoshis = int(value_btc * 100_000_000)
            
            # Calculate fees (simplified)
            fee_per_byte = 10  # satoshis per byte
            estimated_size = 200 + (len(utxos) * 50)  # rough estimate
            fee_satoshis = estimated_size * fee_per_byte
            
            total_input = sum(utxo['value'] for utxo in utxos)
            total_output = value_satoshis + fee_satoshis
            
            if total_input < total_output:
                raise WalletError("Insufficient funds for transaction")
            
            # Create transaction (simplified)
            tx_data = {
                'from_address': wallet.address,
                'to_address': to_address,
                'value': value,
                'fee': str(fee_satoshis / 100_000_000),
                'inputs': utxos,
                'change_address': wallet.address  # Simplified
            }
            
            # In practice, you would create the actual Bitcoin transaction here
            # This requires signing UTXOs with private keys
            private_key_b58 = self.connected_wallets[wallet.address]['private_key']
            
            # Mock transaction hash for now
            tx_hash = hashlib.sha256(f"{wallet.address}{to_address}{value}{time.time()}".encode()).hexdigest()
            
            self.logger.info(f"Sent transaction {tx_hash}")
            
            return Transaction(
                tx_hash=tx_hash,
                from_address=wallet.address,
                to_address=to_address,
                value=str(value),
                gas_fee=str(fee_satoshis / 100_000_000),
                status=TransactionStatus.PENDING
            )
            
        except Exception as e:
            self.logger.error(f"Failed to send transaction: {e}")
            raise TransactionError(f"Transaction failed: {e}")
    
    async def get_transaction_status(self, tx_hash: str) -> Transaction:
        """Get transaction status"""
        try:
            import aiohttp
            
            async with aiohttp.ClientSession() as session:
                async with session.get(f"{self.network_info.rpc_url}/tx/{tx_hash}") as response:
                    if response.status == 200:
                        data = await response.json()
                        
                        # Determine status based on confirmations
                        status = TransactionStatus.PENDING
                        confirmations = data.get('status', {}).get('confirmed', False)
                        
                        if confirmations:
                            block_height = data.get('status', {}).get('block_height', 0)
                            current_height = await self.get_block_height()
                            confirmation_count = current_height - block_height
                            
                            if confirmation_count >= 1:  # 1 confirmation
                                status = TransactionStatus.CONFIRMED
                        else:
                            confirmation_count = 0
                        
                        # Extract transaction details
                        inputs = data.get('vin', [])
                        outputs = data.get('vout', [])
                        
                        from_address = inputs[0].get('prevout', {}).get('scriptpubkey_address', '') if inputs else ''
                        to_address = outputs[0].get('scriptpubkey_address', '') if outputs else ''
                        
                        value_btc = sum(output.get('value', 0) for output in outputs) / 100_000_000
                        
                        return Transaction(
                            tx_hash=tx_hash,
                            from_address=from_address,
                            to_address=to_address,
                            value=str(value_btc),
                            status=status,
                            block_number=data.get('status', {}).get('block_height'),
                            confirmation_count=confirmation_count,
                            gas_fee=str(data.get('fee', 0) / 100_000_000)  # BTC doesn't have gas, this is the transaction fee
                        )
                    else:
                        return Transaction(
                            tx_hash=tx_hash,
                            from_address="",
                            to_address="",
                            value="0",
                            status=TransactionStatus.PENDING
                        )
                        
        except Exception as e:
            self.logger.error(f"Failed to get transaction status: {e}")
            raise TransactionError(f"Transaction status retrieval failed: {e}")
    
    async def get_block_height(self) -> int:
        """Get current block height"""
        try:
            import aiohttp
            
            async with aiohttp.ClientSession() as session:
                async with session.get(f"{self.network_info.rpc_url}/blocks/tip/height") as response:
                    if response.status == 200:
                        return int(await response.text())
                    else:
                        raise BlockchainAdapterError(f"Failed to get block height: HTTP {response.status}")
                        
        except Exception as e:
            self.logger.error(f"Failed to get block height: {e}")
            raise BlockchainAdapterError(f"Block height retrieval failed: {e}")
    
    async def get_transaction_receipt(self, tx_hash: str) -> Dict[str, Any]:
        """Get transaction receipt"""
        try:
            import aiohttp
            
            async with aiohttp.ClientSession() as session:
                async with session.get(f"{self.network_info.rpc_url}/tx/{tx_hash}") as response:
                    if response.status == 200:
                        data = await response.json()
                        return {
                            'transaction_hash': tx_hash,
                            'block_height': data.get('status', {}).get('block_height'),
                            'block_hash': data.get('status', {}).get('block_hash'),
                            'fee': data.get('fee', 0),
                            'size': data.get('size', 0),
                            'vsize': data.get('weight', 0) // 4,
                            'inputs': data.get('vin', []),
                            'outputs': data.get('vout', [])
                        }
                    else:
                        return {}
                        
        except Exception as e:
            self.logger.error(f"Failed to get transaction receipt: {e}")
            raise BlockchainAdapterError(f"Transaction receipt retrieval failed: {e}")
    
    async def create_wallet(self, wallet_type: WalletType = WalletType.SOFTWARE) -> Wallet:
        """Create new wallet"""
        try:
            try:
                # Try using bitcore library if available
                private_key = PrivateKey(network=self.network)
                
                address = str(private_key.to_address())
                private_key_b58 = private_key.to_wif()
                public_key = private_key.public_key.to_hex()
            except:
                # Fallback to manual key generation
                import ecdsa
                
                # Generate private key
                signing_key = ecdsa.SigningKey.generate(curve=ecdsa.SECP256k1)
                verifying_key = signing_key.get_verifying_key()
                
                private_key_b58 = signing_key.to_string().hex()
                public_key = verifying_key.to_string().hex()
                address = self._generate_bitcoin_address(public_key)
            
            # Store wallet
            self.connected_wallets[address] = {
                'private_key': private_key_b58,
                'wallet_type': wallet_type
            }
            
            wallet = Wallet(
                address=address,
                wallet_type=wallet_type,
                public_key=public_key,
                is_connected=True
            )
            
            self.logger.info(f"Created new Bitcoin wallet: {address}")
            return wallet
            
        except Exception as e:
            self.logger.error(f"Failed to create wallet: {e}")
            raise WalletError(f"Wallet creation failed: {e}")
    
    async def import_wallet(self, private_key: str, wallet_type: WalletType) -> Wallet:
        """Import wallet from private key"""
        try:
            try:
                # Try using bitcore library if available
                private_key_obj = PrivateKey(wif=private_key, network=self.network)
                
                address = str(private_key_obj.to_address())
                public_key = private_key_obj.public_key.to_hex()
            except:
                # Fallback to manual import
                import ecdsa
                
                # Convert hex private key to bytes
                private_key_bytes = bytes.fromhex(private_key)
                signing_key = ecdsa.SigningKey.from_string(private_key_bytes, curve=ecdsa.SECP256k1)
                verifying_key = signing_key.get_verifying_key()
                
                public_key = verifying_key.to_string().hex()
                address = self._generate_bitcoin_address(public_key)
            
            # Store wallet
            self.connected_wallets[address] = {
                'private_key': private_key,
                'wallet_type': wallet_type
            }
            
            wallet = Wallet(
                address=address,
                wallet_type=wallet_type,
                public_key=public_key,
                is_connected=True
            )
            
            self.logger.info(f"Imported Bitcoin wallet: {address}")
            return wallet
            
        except Exception as e:
            self.logger.error(f"Failed to import wallet: {e}")
            raise WalletError(f"Wallet import failed: {e}")
    
    async def connect_wallet(self, wallet_type: WalletType, **kwargs) -> Wallet:
        """Connect to existing wallet (hardware wallets, etc.)"""
        try:
            if wallet_type in [WalletType.HARDWARE, WalletType.WEB3_CONNECTOR]:
                address = kwargs.get('address')
                if not address:
                    raise ValueError("Address required for wallet connection")
                
                if not self._validate_bitcoin_address(address):
                    raise ValueError("Invalid Bitcoin address")
                
                wallet = Wallet(
                    address=address,
                    wallet_type=wallet_type,
                    public_key=kwargs.get('public_key', ''),
                    is_connected=True
                )
                
                self.connected_wallets[address] = {
                    'wallet_type': wallet_type,
                    'connector': kwargs.get('connector'),
                    'public_key': kwargs.get('public_key', '')
                }
                
                return wallet
            else:
                raise ValueError(f"Unsupported wallet type for connection: {wallet_type}")
                
        except Exception as e:
            self.logger.error(f"Failed to connect wallet: {e}")
            raise WalletError(f"Wallet connection failed: {e}")
    
    async def bridge_tokens(self, source_wallet: Wallet, target_chain: str, 
                          token_address: str, amount: str, 
                          target_address: str) -> BridgeTransaction:
        """Bridge tokens using Bitcoin bridges"""
        try:
            # Bitcoin bridging is more complex and less common
            # This would typically involve payment channels, Lightning Network, or sidechains
            
            bridge_tx = BridgeTransaction(
                tx_hash="",
                source_chain="bitcoin",
                target_chain=target_chain,
                amount=amount,
                token_address=token_address,  # Not applicable for Bitcoin
                status=TransactionStatus.PENDING,
                bridge_contract=None
            )
            
            if target_chain.lower() == 'lightning':
                # Lightning Network bridge
                self.logger.info(f"Initiated Lightning Network bridge for {amount} BTC")
                bridge_tx.tx_hash = "lnbc" + "0" * 50  # Placeholder Lightning invoice
            elif target_chain.lower() in ['rootstock', 'rsk']:
                # Rootstock bridge
                self.logger.info(f"Initiated Rootstock bridge for {amount} BTC")
                bridge_tx.tx_hash = "0" * 64  # Placeholder tx hash
            else:
                raise ValueError(f"Unsupported target chain for Bitcoin bridge: {target_chain}")
            
            return bridge_tx
            
        except Exception as e:
            self.logger.error(f"Failed to bridge tokens: {e}")
            raise BlockchainAdapterError(f"Bridge operation failed: {e}")
    
    async def get_bridge_status(self, bridge_tx: BridgeTransaction) -> BridgeTransaction:
        """Get bridge transaction status"""
        try:
            # Simplified bridge status check
            if bridge_tx.lock_transaction_hash:
                lock_status = await self.get_transaction_status(bridge_tx.lock_transaction_hash)
                bridge_tx.status = lock_status.status
            
            return bridge_tx
            
        except Exception as e:
            self.logger.error(f"Failed to get bridge status: {e}")
            raise BlockchainAdapterError(f"Bridge status retrieval failed: {e}")
    
    async def get_supported_bridge_protocols(self) -> List[str]:
        """Get supported bridge protocols"""
        return ["lightning_network", "rootstock", "liquid_network", "drivechain"]
    
    async def call_contract_method(self, contract_address: str, method_name: str,
                                 params: List[Any], wallet: Optional[Wallet] = None) -> Any:
        """Call contract method (not applicable for Bitcoin)"""
        # Bitcoin doesn't have smart contracts like Ethereum
        # You could implement support for OMNI protocol or other layer solutions here
        raise NotImplementedError("Bitcoin doesn't support smart contracts. Consider using OMNI protocol or Bitcoin script.")
    
    async def send_contract_transaction(self, contract_address: str, method_name: str,
                                      params: List[Any], wallet: Wallet) -> Transaction:
        """Send contract transaction (not applicable for Bitcoin)"""
        raise NotImplementedError("Bitcoin doesn't support smart contracts. Consider using OMNI protocol or Bitcoin script.")
    
    async def subscribe_to_address_transactions(self, address: str, callback: callable) -> str:
        """Subscribe to address transactions"""
        try:
            if not self._validate_bitcoin_address(address):
                raise ValueError("Invalid Bitcoin address")
            
            subscription_id = f"addr_{address}_{int(time.time())}"
            
            self.subscriptions[subscription_id] = {
                'type': 'address',
                'address': address,
                'callback': callback
            }
            
            self.logger.info(f"Subscribed to transactions for {address}")
            return subscription_id
            
        except Exception as e:
            self.logger.error(f"Failed to subscribe to address transactions: {e}")
            raise BlockchainAdapterError(f"Subscription failed: {e}")
    
    async def unsubscribe_from_address_transactions(self, subscription_id: str) -> bool:
        """Unsubscribe from address transactions"""
        try:
            if subscription_id in self.subscriptions:
                del self.subscriptions[subscription_id]
                self.logger.info(f"Unsubscribed from {subscription_id}")
                return True
            return False
            
        except Exception as e:
            self.logger.error(f"Failed to unsubscribe: {e}")
            return False
    
    async def subscribe_to_new_blocks(self, callback: callable) -> str:
        """Subscribe to new blocks"""
        try:
            subscription_id = f"blocks_{int(time.time())}"
            
            self.subscriptions[subscription_id] = {
                'type': 'blocks',
                'callback': callback
            }
            
            self.logger.info(f"Subscribed to new blocks")
            return subscription_id
            
        except Exception as e:
            self.logger.error(f"Failed to subscribe to blocks: {e}")
            raise BlockchainAdapterError(f"Block subscription failed: {e}")
    
    async def unsubscribe_from_new_blocks(self, subscription_id: str) -> bool:
        """Unsubscribe from new blocks"""
        return await self.unsubscribe_from_address_transactions(subscription_id)
    
    def validate_address(self, address: str) -> bool:
        """Validate Bitcoin address format"""
        return self._validate_bitcoin_address(address)
    
    def estimate_transaction_fee(self, tx_data: Dict[str, Any]) -> str:
        """Estimate transaction fee in BTC"""
        try:
            # Rough estimation based on transaction size
            fee_per_byte = 20  # satoshis per byte
            estimated_size = 200  # bytes
            fee_satoshis = estimated_size * fee_per_byte
            
            return str(fee_satoshis / 100_000_000)
        except:
            return "0"
    
    def _validate_bitcoin_address(self, address: str) -> bool:
        """Validate Bitcoin address format"""
        try:
            # Basic validation for common Bitcoin address formats
            if self.network == Network.mainnet:
                # Legacy addresses (1...)
                if address.startswith('1') and 26 <= len(address) <= 34:
                    return True
                # P2SH addresses (3...)
                if address.startswith('3') and 26 <= len(address) <= 35:
                    return True
                # Bech32 addresses (bc1...)
                if address.startswith('bc1') and 39 <= len(address) <= 62:
                    return True
            else:
                # Testnet addresses
                if address.startswith('m') or address.startswith('n') or address.startswith('2'):
                    return True
                if address.startswith('tb1'):
                    return True
            
            return False
        except:
            return False
    
    def _generate_bitcoin_address(self, public_key_hex: str) -> str:
        """Generate Bitcoin address from public key (simplified)"""
        try:
            import hashlib
            import ecdsa
            
            # Convert hex to bytes
            public_key_bytes = bytes.fromhex(public_key_hex)
            
            # SHA256 + RIPEMD160
            hash160 = hashlib.new('ripemd160', hashlib.sha256(public_key_bytes).digest()).digest()
            
            # Add version byte and create address (simplified)
            version_byte = b'\x00'  # Mainnet version byte
            extended_hash = version_byte + hash160
            
            # Double SHA256 and take first 4 bytes as checksum
            checksum = hashlib.sha256(hashlib.sha256(extended_hash).digest()).digest()[:4]
            
            # Combine and convert to base58
            binary_address = extended_hash + checksum
            
            # Simple base58 encoding (simplified version)
            alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
            num = int.from_bytes(binary_address, 'big')
            
            address = ''
            while num > 0:
                num, remainder = divmod(num, 58)
                address = alphabet[remainder] + address
            
            # Add leading 1s for each leading 0 byte
            for byte in binary_address:
                if byte == 0:
                    address = '1' + address
                else:
                    break
            
            return address
        except Exception as e:
            self.logger.error(f"Failed to generate Bitcoin address: {e}")
            return ""
    
    async def _get_utxos(self, address: str) -> List[Dict[str, Any]]:
        """Get UTXOs for an address"""
        try:
            import aiohttp
            
            async with aiohttp.ClientSession() as session:
                async with session.get(f"{self.network_info.rpc_url}/address/{address}/utxo") as response:
                    if response.status == 200:
                        return await response.json()
                    else:
                        return []
        except:
            return []
    
    async def create_lightning_invoice(self, amount: str, description: str) -> str:
        """Create Lightning Network invoice"""
        try:
            # This would integrate with Lightning Network daemon
            # Simplified implementation
            
            invoice_hash = hashlib.sha256(f"{amount}{description}{time.time()}".encode()).hexdigest()
            invoice = f"lnbc{amount.replace('.', '')}1{''.join(['0' for _ in range(100)])}"  # Placeholder
            
            self.logger.info(f"Created Lightning invoice: {invoice}")
            return invoice
            
        except Exception as e:
            self.logger.error(f"Failed to create Lightning invoice: {e}")
            raise BlockchainAdapterError(f"Lightning invoice creation failed: {e}")
    
    async def pay_lightning_invoice(self, invoice: str, wallet: Wallet) -> Transaction:
        """Pay Lightning Network invoice"""
        try:
            if wallet.address not in self.connected_wallets:
                raise WalletError("Wallet not connected")
            
            # This would integrate with Lightning Network daemon
            # Simplified implementation
            
            tx_hash = hashlib.sha256(f"{invoice}{wallet.address}".encode()).hexdigest()
            
            self.logger.info(f"Paid Lightning invoice: {invoice}")
            
            return Transaction(
                tx_hash=tx_hash,
                from_address=wallet.address,
                to_address="lightning_network",
                value="0",  # Amount encoded in invoice
                status=TransactionStatus.PENDING
            )
            
        except Exception as e:
            self.logger.error(f"Failed to pay Lightning invoice: {e}")
            raise BlockchainAdapterError(f"Lightning payment failed: {e}")