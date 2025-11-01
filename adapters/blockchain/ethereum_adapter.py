"""
Ethereum Blockchain Adapter
Implementation for Ethereum mainnet and testnets with Web3 integration
"""

import asyncio
import json
import logging
from typing import Dict, List, Optional, Any, Union
from decimal import Decimal
import time

from web3 import Web3
from web3.middleware import geth_poa_middleware
from web3.types import TxReceipt, BlockData
from eth_account import Account
from eth_account.messages import encode_defunct
from hexbytes import HexBytes

from .base_adapter import (
    BaseBlockchainAdapter, NetworkInfo, NetworkType, Wallet, WalletType,
    Transaction, TransactionStatus, BridgeTransaction, BlockchainAdapterError,
    ConnectionError, TransactionError, WalletError
)

logger = logging.getLogger(__name__)


class EthereumAdapter(BaseBlockchainAdapter):
    """Ethereum blockchain adapter implementation"""
    
    def __init__(self, network_type: NetworkType = NetworkType.MAINNET, 
                 custom_rpc_url: Optional[str] = None):
        # Set up network configuration
        if network_type == NetworkType.MAINNET:
            network_info = NetworkInfo(
                network_type=NetworkType.MAINNET,
                chain_id=1,
                name="Ethereum Mainnet",
                native_currency="ETH",
                rpc_url=custom_rpc_url or "https://mainnet.infura.io/v3/YOUR_PROJECT_ID",
                block_explorer="https://etherscan.io",
                block_time=12
            )
        elif network_type == NetworkType.TESTNET:
            network_info = NetworkInfo(
                network_type=NetworkType.TESTNET,
                chain_id=11155111,  # Sepolia
                name="Ethereum Sepolia Testnet",
                native_currency="ETH",
                rpc_url=custom_rpc_url or "https://sepolia.infura.io/v3/YOUR_PROJECT_ID",
                block_explorer="https://sepolia.etherscan.io",
                block_time=12
            )
        else:
            raise ValueError(f"Unsupported network type: {network_type}")
        
        super().__init__(network_info)
        
        self.w3 = None
        self.subscriptions = {}
        self.connected_wallets = {}
        self.bridge_contracts = {
            "canonical_bridge": "0x4AA42145Aa6E34572Da542AF261752eA2FD1bC4",  # ETH Bridge
            "hop_bridge": "0xb8901acB83ed3DbD9CCa3678Df5f5C80b4B98071",  # Hop Bridge
            "polygon_bridge": "0xA0c68C638235ee32657e8f720a23ceC1bFc7C11a"  # Polygon Bridge
        }
    
    async def connect(self) -> bool:
        """Connect to Ethereum network"""
        try:
            self.w3 = Web3(Web3.HTTPProvider(self.network_info.rpc_url))
            
            # Check if connected
            if not self.w3.is_connected():
                raise ConnectionError("Failed to connect to Ethereum network")
            
            # Add middleware for testnets (PoA)
            if self.network_info.network_type != NetworkType.MAINNET:
                self.w3.middleware_onion.inject(geth_poa_middleware, layer=0)
            
            # Test connection
            block_number = self.w3.eth.block_number
            self.logger.info(f"Connected to Ethereum {self.network_info.name}, current block: {block_number}")
            
            self.connected = True
            return True
            
        except Exception as e:
            self.logger.error(f"Failed to connect to Ethereum: {e}")
            raise ConnectionError(f"Ethereum connection failed: {e}")
    
    async def disconnect(self) -> bool:
        """Disconnect from Ethereum network"""
        try:
            # Cancel subscriptions
            for subscription_id in self.subscriptions:
                await self.unsubscribe_from_address_transactions(subscription_id)
            
            self.subscriptions.clear()
            self.connected_wallets.clear()
            self.connected = False
            self.w3 = None
            
            self.logger.info("Disconnected from Ethereum network")
            return True
            
        except Exception as e:
            self.logger.error(f"Failed to disconnect from Ethereum: {e}")
            return False
    
    async def get_balance(self, address: str) -> str:
        """Get ETH balance for address"""
        try:
            if not self.w3 or not self.w3.is_connected():
                raise ConnectionError("Not connected to Ethereum network")
            
            # Validate address
            if not self.w3.is_address(address):
                raise ValueError(f"Invalid Ethereum address: {address}")
            
            # Convert to checksum address
            address = self.w3.to_checksum_address(address)
            
            # Get balance in wei
            balance_wei = self.w3.eth.get_balance(address)
            
            # Convert to ETH
            balance_eth = self.w3.from_wei(balance_wei, 'ether')
            
            self.logger.debug(f"Balance for {address}: {balance_eth} ETH")
            return str(balance_eth)
            
        except Exception as e:
            self.logger.error(f"Failed to get balance: {e}")
            raise WalletError(f"Balance retrieval failed: {e}")
    
    async def get_token_balance(self, address: str, token_address: str) -> str:
        """Get ERC-20 token balance"""
        try:
            if not self.w3 or not self.w3.is_connected():
                raise ConnectionError("Not connected to Ethereum network")
            
            # ERC-20 token ABI (simplified)
            token_abi = [
                {"constant": True, "inputs": [{"name": "_owner", "type": "address"}],
                 "name": "balanceOf", "outputs": [{"name": "balance", "type": "uint256"}],
                 "type": "function"},
                {"constant": True, "inputs": [], "name": "decimals", "outputs": [{"name": "", "type": "uint8"}],
                 "type": "function"},
                {"constant": True, "inputs": [], "name": "symbol", "outputs": [{"name": "", "type": "string"}],
                 "type": "function"}
            ]
            
            # Validate addresses
            if not self.w3.is_address(address) or not self.w3.is_address(token_address):
                raise ValueError("Invalid address format")
            
            address = self.w3.to_checksum_address(address)
            token_address = self.w3.to_checksum_address(token_address)
            
            # Create contract instance
            token_contract = self.w3.eth.contract(address=token_address, abi=token_abi)
            
            # Get balance and decimals
            balance_wei = token_contract.functions.balanceOf(address).call()
            decimals = token_contract.functions.decimals().call()
            
            # Convert to human readable format
            balance = balance_wei / (10 ** decimals)
            
            self.logger.debug(f"Token balance: {balance} tokens")
            return str(balance)
            
        except Exception as e:
            self.logger.error(f"Failed to get token balance: {e}")
            raise WalletError(f"Token balance retrieval failed: {e}")
    
    async def send_transaction(self, wallet: Wallet, to_address: str, 
                             value: str, data: Optional[str] = None) -> Transaction:
        """Send ETH transaction"""
        try:
            if not self.w3 or not self.w3.is_connected():
                raise ConnectionError("Not connected to Ethereum network")
            
            if wallet.address not in self.connected_wallets:
                raise WalletError("Wallet not connected")
            
            # Validate addresses
            if not self.w3.is_address(to_address):
                raise ValueError(f"Invalid recipient address: {to_address}")
            
            to_address = self.w3.to_checksum_address(to_address)
            from_address = self.w3.to_checksum_address(wallet.address)
            
            # Convert value to wei
            value_wei = self.w3.to_wei(value, 'ether')
            
            # Build transaction
            tx_params = {
                'from': from_address,
                'to': to_address,
                'value': value_wei,
                'nonce': self.w3.eth.get_transaction_count(from_address),
                'gas': 21000,  # Basic transfer
                'gasPrice': self.w3.eth.gas_price,
            }
            
            # Add data if provided
            if data:
                tx_params['data'] = data
            
            # Estimate gas if needed
            if not tx_params.get('gas'):
                tx_params['gas'] = self.w3.eth.estimate_gas(tx_params)
            
            # Sign transaction
            private_key = self.connected_wallets[wallet.address]['private_key']
            signed_tx = self.w3.eth.account.sign_transaction(tx_params, private_key)
            
            # Send transaction
            tx_hash = self.w3.eth.send_raw_transaction(signed_tx.rawTransaction)
            
            self.logger.info(f"Sent transaction {tx_hash.hex()}")
            
            return Transaction(
                tx_hash=tx_hash.hex(),
                from_address=from_address,
                to_address=to_address,
                value=str(value),
                gas_fee=str(self.w3.from_wei(tx_params['gasPrice'] * tx_params['gas'], 'ether')),
                status=TransactionStatus.PENDING
            )
            
        except Exception as e:
            self.logger.error(f"Failed to send transaction: {e}")
            raise TransactionError(f"Transaction failed: {e}")
    
    async def get_transaction_status(self, tx_hash: str) -> Transaction:
        """Get transaction status"""
        try:
            if not self.w3 or not self.w3.is_connected():
                raise ConnectionError("Not connected to Ethereum network")
            
            # Get transaction receipt
            receipt = self.w3.eth.get_transaction_receipt(tx_hash)
            
            if receipt is None:
                return Transaction(
                    tx_hash=tx_hash,
                    from_address="",
                    to_address="",
                    value="0",
                    status=TransactionStatus.PENDING
                )
            
            # Determine status
            if receipt.status == 1:
                status = TransactionStatus.CONFIRMED
            else:
                status = TransactionStatus.FAILED
            
            # Get transaction details
            tx = self.w3.eth.get_transaction(tx_hash)
            
            return Transaction(
                tx_hash=tx_hash,
                from_address=tx['from'],
                to_address=tx['to'] or "",
                value=str(self.w3.from_wei(tx['value'], 'ether')),
                gas_fee=str(self.w3.from_wei(receipt.gas_used * tx['gasPrice'], 'ether')),
                status=status,
                block_number=receipt.block_number,
                gas_used=receipt.gas_used,
                confirmation_count=await self._get_confirmation_count(receipt.block_number)
            )
            
        except Exception as e:
            self.logger.error(f"Failed to get transaction status: {e}")
            raise TransactionError(f"Transaction status retrieval failed: {e}")
    
    async def get_block_height(self) -> int:
        """Get current block number"""
        try:
            if not self.w3 or not self.w3.is_connected():
                raise ConnectionError("Not connected to Ethereum network")
            
            return self.w3.eth.block_number
            
        except Exception as e:
            self.logger.error(f"Failed to get block height: {e}")
            raise BlockchainAdapterError(f"Block height retrieval failed: {e}")
    
    async def get_transaction_receipt(self, tx_hash: str) -> Dict[str, Any]:
        """Get transaction receipt"""
        try:
            if not self.w3 or not self.w3.is_connected():
                raise ConnectionError("Not connected to Ethereum network")
            
            receipt = self.w3.eth.get_transaction_receipt(tx_hash)
            
            if receipt is None:
                return {}
            
            return {
                'transaction_hash': receipt.transactionHash.hex(),
                'block_number': receipt.blockNumber,
                'gas_used': receipt.gasUsed,
                'cumulative_gas_used': receipt.cumulativeGasUsed,
                'status': receipt.status,
                'logs': [log.dict() for log in receipt.logs]
            }
            
        except Exception as e:
            self.logger.error(f"Failed to get transaction receipt: {e}")
            raise BlockchainAdapterError(f"Transaction receipt retrieval failed: {e}")
    
    async def create_wallet(self, wallet_type: WalletType = WalletType.SOFTWARE) -> Wallet:
        """Create new wallet"""
        try:
            # Generate new account
            account = Account.create()
            
            private_key = account.key.hex()
            address = account.address
            
            # Store wallet
            self.connected_wallets[address] = {
                'private_key': private_key,
                'wallet_type': wallet_type
            }
            
            wallet = Wallet(
                address=address,
                wallet_type=wallet_type,
                public_key=account.key.hex(),
                is_connected=True
            )
            
            self.logger.info(f"Created new wallet: {address}")
            return wallet
            
        except Exception as e:
            self.logger.error(f"Failed to create wallet: {e}")
            raise WalletError(f"Wallet creation failed: {e}")
    
    async def import_wallet(self, private_key: str, wallet_type: WalletType) -> Wallet:
        """Import wallet from private key"""
        try:
            # Validate private key format
            if not private_key.startswith('0x'):
                private_key = f"0x{private_key}"
            
            if len(private_key) != 66:
                raise ValueError("Invalid private key length")
            
            # Create account from private key
            account = Account.from_key(private_key)
            address = account.address
            
            # Store wallet
            self.connected_wallets[address] = {
                'private_key': private_key,
                'wallet_type': wallet_type
            }
            
            wallet = Wallet(
                address=address,
                wallet_type=wallet_type,
                public_key=account.key.hex(),
                is_connected=True
            )
            
            self.logger.info(f"Imported wallet: {address}")
            return wallet
            
        except Exception as e:
            self.logger.error(f"Failed to import wallet: {e}")
            raise WalletError(f"Wallet import failed: {e}")
    
    async def connect_wallet(self, wallet_type: WalletType, **kwargs) -> Wallet:
        """Connect to existing wallet (web3 connectors)"""
        try:
            if wallet_type == WalletType.WEB3_CONNECTOR:
                # Handle MetaMask or other web3 wallets
                address = kwargs.get('address')
                if not address:
                    raise ValueError("Address required for web3 connector")
                
                if not self.w3.is_address(address):
                    raise ValueError("Invalid address")
                
                address = self.w3.to_checksum_address(address)
                
                wallet = Wallet(
                    address=address,
                    wallet_type=wallet_type,
                    public_key="",  # Not available from web3 connector
                    is_connected=True
                )
                
                self.connected_wallets[address] = {
                    'wallet_type': wallet_type,
                    'connector': kwargs.get('connector')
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
        """Bridge tokens using supported protocols"""
        try:
            # This is a simplified implementation
            # In practice, you'd use specific bridge protocols
            
            bridge_tx = BridgeTransaction(
                tx_hash="",
                source_chain="ethereum",
                target_chain=target_chain,
                amount=amount,
                token_address=token_address,
                status=TransactionStatus.PENDING
            )
            
            # Here you would implement actual bridge logic
            # For now, return a placeholder
            bridge_tx.tx_hash = "0x" + "0" * 64
            
            self.logger.info(f"Initiated bridge from Ethereum to {target_chain}")
            return bridge_tx
            
        except Exception as e:
            self.logger.error(f"Failed to bridge tokens: {e}")
            raise BlockchainAdapterError(f"Bridge operation failed: {e}")
    
    async def get_bridge_status(self, bridge_tx: BridgeTransaction) -> BridgeTransaction:
        """Get bridge transaction status"""
        try:
            # Simplified implementation
            # In practice, you'd check the actual bridge status
            
            current_block = await self.get_block_height()
            # Mock implementation - would check actual bridge contract
            
            return bridge_tx
            
        except Exception as e:
            self.logger.error(f"Failed to get bridge status: {e}")
            raise BlockchainAdapterError(f"Bridge status retrieval failed: {e}")
    
    async def get_supported_bridge_protocols(self) -> List[str]:
        """Get supported bridge protocols"""
        return ["canonical_bridge", "hop_bridge", "polygon_bridge", "synapse"]
    
    async def call_contract_method(self, contract_address: str, method_name: str,
                                 params: List[Any], wallet: Optional[Wallet] = None) -> Any:
        """Call smart contract method (read-only)"""
        try:
            if not self.w3 or not self.w3.is_connected():
                raise ConnectionError("Not connected to Ethereum network")
            
            # Common ERC-20 ABI for examples
            abi = [
                {
                    "constant": True,
                    "inputs": [],
                    "name": "name",
                    "outputs": [{"name": "", "type": "string"}],
                    "type": "function"
                },
                {
                    "constant": True,
                    "inputs": [],
                    "name": "decimals",
                    "outputs": [{"name": "", "type": "uint8"}],
                    "type": "function"
                },
                {
                    "constant": True,
                    "inputs": [],
                    "name": "symbol",
                    "outputs": [{"name": "", "type": "string"}],
                    "type": "function"
                },
                {
                    "constant": True,
                    "inputs": [{"name": "_owner", "type": "address"}],
                    "name": "balanceOf",
                    "outputs": [{"name": "balance", "type": "uint256"}],
                    "type": "function"
                }
            ]
            
            if not self.w3.is_address(contract_address):
                raise ValueError("Invalid contract address")
            
            contract_address = self.w3.to_checksum_address(contract_address)
            contract = self.w3.eth.contract(address=contract_address, abi=abi)
            
            # Get method function
            method = getattr(contract.functions, method_name)
            
            # Call method
            result = method(*params).call()
            
            self.logger.debug(f"Called contract method {method_name}: {result}")
            return result
            
        except Exception as e:
            self.logger.error(f"Failed to call contract method: {e}")
            raise BlockchainAdapterError(f"Contract call failed: {e}")
    
    async def send_contract_transaction(self, contract_address: str, method_name: str,
                                      params: List[Any], wallet: Wallet) -> Transaction:
        """Send smart contract transaction"""
        try:
            if wallet.address not in self.connected_wallets:
                raise WalletError("Wallet not connected")
            
            # Common ERC-20 ABI for examples
            abi = [
                {
                    "constant": False,
                    "inputs": [
                        {"name": "_to", "type": "address"},
                        {"name": "_value", "type": "uint256"}
                    ],
                    "name": "transfer",
                    "outputs": [{"name": "", "type": "bool"}],
                    "type": "function"
                },
                {
                    "constant": False,
                    "inputs": [
                        {"name": "_spender", "type": "address"},
                        {"name": "_value", "type": "uint256"}
                    ],
                    "name": "approve",
                    "outputs": [{"name": "", "type": "bool"}],
                    "type": "function"
                }
            ]
            
            if not self.w3.is_address(contract_address):
                raise ValueError("Invalid contract address")
            
            contract_address = self.w3.to_checksum_address(contract_address)
            contract = self.w3.eth.contract(address=contract_address, abi=abi)
            
            # Get method function
            method = getattr(contract.functions, method_name)
            
            # Build transaction
            from_address = self.w3.to_checksum_address(wallet.address)
            
            tx_params = {
                'from': from_address,
                'to': contract_address,
                'nonce': self.w3.eth.get_transaction_count(from_address),
                'gas': 100000,  # Default gas limit
                'gasPrice': self.w3.eth.gas_price,
            }
            
            # Build transaction data
            tx_data = method(*params).build_transaction(tx_params)
            tx_data['gas'] = self.w3.eth.estimate_gas(tx_data)
            
            # Sign and send transaction
            private_key = self.connected_wallets[wallet.address]['private_key']
            signed_tx = self.w3.eth.account.sign_transaction(tx_data, private_key)
            tx_hash = self.w3.eth.send_raw_transaction(signed_tx.rawTransaction)
            
            self.logger.info(f"Sent contract transaction {tx_hash.hex()}")
            
            return Transaction(
                tx_hash=tx_hash.hex(),
                from_address=from_address,
                to_address=contract_address,
                value="0",  # Contract transactions typically don't send value
                gas_fee=str(self.w3.from_wei(tx_data['gasPrice'] * tx_data['gas'], 'ether')),
                status=TransactionStatus.PENDING
            )
            
        except Exception as e:
            self.logger.error(f"Failed to send contract transaction: {e}")
            raise TransactionError(f"Contract transaction failed: {e}")
    
    async def subscribe_to_address_transactions(self, address: str, callback: callable) -> str:
        """Subscribe to address transactions"""
        try:
            if not self.w3 or not self.w3.is_connected():
                raise ConnectionError("Not connected to Ethereum network")
            
            # Web3.py subscriptions (requires websocket connection)
            # This is a simplified implementation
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
        """Validate Ethereum address format"""
        try:
            return self.w3.is_address(address) if self.w3 else False
        except:
            return False
    
    def estimate_transaction_fee(self, tx_data: Dict[str, Any]) -> str:
        """Estimate transaction fee in ETH"""
        try:
            if not self.w3 or not self.w3.is_connected():
                return "0"
            
            gas_limit = tx_data.get('gas', 21000)
            gas_price = self.w3.eth.gas_price
            
            fee_wei = gas_limit * gas_price
            return str(self.w3.from_wei(fee_wei, 'ether'))
            
        except:
            return "0"
    
    async def _get_confirmation_count(self, block_number: int) -> int:
        """Get confirmation count for a block"""
        try:
            current_block = await self.get_block_height()
            return max(0, current_block - block_number)
        except:
            return 0