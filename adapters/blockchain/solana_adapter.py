"""
Solana Blockchain Adapter
Implementation for Solana network with program interactions and transaction handling
"""

import asyncio
import json
import logging
from typing import Dict, List, Optional, Any, Union
from decimal import Decimal
import time

try:
    from solana.rpc.async_api import AsyncClient
    from solana.rpc.commitment import Confirmed, Finalized, Processed
    from solana.rpc.types import TxOpts
    from solders.pubkey import Pubkey
    from solders.keypair import Keypair
    from solders.transaction import VersionedTransaction
    from solders.system_program import (
        transfer, TransferParams,
        create_account, CreateAccountParams
    )
    from solders.spl.token import (
        initialize_mint, InitializeMintParams,
        initialize_account, InitializeAccountParams,
        transfer as spl_transfer, TransferParams
    )
    from solders.account import Account
    from solders.rpc.responses import RpcLogsResponse
except ImportError:
    print("Solana dependencies not installed. Please install with: pip install solders")
    # Continue with basic implementation

from .base_adapter import (
    BaseBlockchainAdapter, NetworkInfo, NetworkType, Wallet, WalletType,
    Transaction, TransactionStatus, BridgeTransaction, BlockchainAdapterError,
    ConnectionError, TransactionError, WalletError
)

logger = logging.getLogger(__name__)


class SolanaAdapter(BaseBlockchainAdapter):
    """Solana blockchain adapter implementation"""
    
    def __init__(self, network_type: NetworkType = NetworkType.MAINNET, 
                 custom_rpc_url: Optional[str] = None):
        # Set up network configuration
        if network_type == NetworkType.MAINNET:
            network_info = NetworkInfo(
                network_type=NetworkType.MAINNET,
                chain_id=101,
                name="Solana Mainnet",
                native_currency="SOL",
                rpc_url=custom_rpc_url or "https://api.mainnet-beta.solana.com",
                block_explorer="https://explorer.solana.com",
                block_time=0.4  # ~400ms
            )
        elif network_type == NetworkType.TESTNET:
            network_info = NetworkInfo(
                network_type=NetworkType.TESTNET,
                chain_id=102,
                name="Solana Testnet",
                native_currency="SOL",
                rpc_url=custom_rpc_url or "https://api.testnet.solana.com",
                block_explorer="https://explorer.solana.com/?cluster=testnet",
                block_time=0.4
            )
        elif network_type == NetworkType.DEVNET:
            network_info = NetworkInfo(
                network_type=NetworkType.DEVNET,
                chain_id=103,
                name="Solana Devnet",
                native_currency="SOL",
                rpc_url=custom_rpc_url or "https://api.devnet.solana.com",
                block_explorer="https://explorer.solana.com/?cluster=devnet",
                block_time=0.4
            )
        else:
            raise ValueError(f"Unsupported network type: {network_type}")
        
        super().__init__(network_info)
        
        self.client = None
        self.subscriptions = {}
        self.connected_wallets = {}
        
        # Common Solana program addresses
        self.programs = {
            "system_program": Pubkey.from_string("11111111111111111111111111111112"),
            "spl_token_program": Pubkey.from_string("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"),
            "associated_token_program": Pubkey.from_string("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"),
            "bridge_program": Pubkey.from_string("wormDTUJ6AWPNvk59vGQbDvGJmqbDTdgWgAqcLBCgUb"),  # Wormhole bridge
            "jupiter_program": Pubkey.from_string("JUP4Fb2cqiRUcaTHdtPCbu18HgsDH5xMpP32xY8ZVJ")
        }
    
    async def connect(self) -> bool:
        """Connect to Solana network"""
        try:
            self.client = AsyncClient(self.network_info.rpc_url)
            
            # Test connection
            version = await self.client.get_version()
            if not version:
                raise ConnectionError("Failed to connect to Solana network")
            
            slot = await self.client.get_slot()
            self.logger.info(f"Connected to Solana {self.network_info.name}, current slot: {slot}")
            
            self.connected = True
            return True
            
        except Exception as e:
            self.logger.error(f"Failed to connect to Solana: {e}")
            raise ConnectionError(f"Solana connection failed: {e}")
    
    async def disconnect(self) -> bool:
        """Disconnect from Solana network"""
        try:
            # Cancel subscriptions
            for subscription_id in self.subscriptions:
                await self.unsubscribe_from_address_transactions(subscription_id)
            
            self.subscriptions.clear()
            self.connected_wallets.clear()
            
            if self.client:
                await self.client.close()
                self.client = None
            
            self.connected = False
            self.logger.info("Disconnected from Solana network")
            return True
            
        except Exception as e:
            self.logger.error(f"Failed to disconnect from Solana: {e}")
            return False
    
    async def get_balance(self, address: str) -> str:
        """Get SOL balance for address"""
        try:
            if not self.client:
                raise ConnectionError("Not connected to Solana network")
            
            # Validate and convert address
            try:
                pubkey = Pubkey.from_string(address)
            except ValueError:
                raise ValueError(f"Invalid Solana address: {address}")
            
            # Get balance in lamports (1 SOL = 1,000,000,000 lamports)
            balance_response = await self.client.get_balance(pubkey)
            balance_lamports = balance_response.value
            
            # Convert to SOL
            balance_sol = balance_lamports / 1_000_000_000
            
            self.logger.debug(f"Balance for {address}: {balance_sol} SOL")
            return str(balance_sol)
            
        except Exception as e:
            self.logger.error(f"Failed to get balance: {e}")
            raise WalletError(f"Balance retrieval failed: {e}")
    
    async def get_token_balance(self, address: str, token_address: str) -> str:
        """Get SPL token balance"""
        try:
            if not self.client:
                raise ConnectionError("Not connected to Solana network")
            
            # Get associated token account
            associated_token_address = await self._get_associated_token_address(address, token_address)
            
            # Get token account info
            account_info = await self.client.get_token_account_balance(associated_token_address)
            
            if not account_info.value:
                return "0"
            
            balance_ui = account_info.value.ui_amount_string
            
            self.logger.debug(f"Token balance for {address}: {balance_ui} tokens")
            return balance_ui
            
        except Exception as e:
            self.logger.error(f"Failed to get token balance: {e}")
            # Return 0 if token account doesn't exist
            return "0"
    
    async def send_transaction(self, wallet: Wallet, to_address: str, 
                             value: str, data: Optional[str] = None) -> Transaction:
        """Send SOL transaction"""
        try:
            if not self.client:
                raise ConnectionError("Not connected to Solana network")
            
            if wallet.address not in self.connected_wallets:
                raise WalletError("Wallet not connected")
            
            # Validate addresses
            try:
                from_pubkey = Pubkey.from_string(wallet.address)
                to_pubkey = Pubkey.from_string(to_address)
            except ValueError as e:
                raise ValueError(f"Invalid address format: {e}")
            
            # Convert value to lamports
            value_sol = Decimal(value)
            value_lamports = int(value_sol * 1_000_000_000)
            
            # Get keypair
            private_key_b58 = self.connected_wallets[wallet.address]['private_key']
            keypair = Keypair.from_bytes(private_key_b58.encode())
            
            # Create transfer instruction
            transfer_instruction = transfer(
                TransferParams(
                    from_pubkey=from_pubkey,
                    to_pubkey=to_pubkey,
                    lamports=value_lamports
                )
            )
            
            # Get recent blockhash
            recent_blockhash = await self.client.get_latest_blockhash()
            
            # Create transaction
            transaction = VersionedTransaction.populate(
                messages=[transfer_instruction],
                keypairs=[keypair]
            )
            transaction.message.recent_blockhash = recent_blockhash.value.blockhash
            
            # Send transaction
            tx_opts = TxOpts(
                skip_preflight=False,
                preflight_commitment=Processed
            )
            
            signature = await self.client.send_transaction(
                transaction,
                keypair,
                opts=tx_opts
            )
            
            tx_hash = signature.value
            
            self.logger.info(f"Sent transaction {tx_hash}")
            
            return Transaction(
                tx_hash=tx_hash,
                from_address=wallet.address,
                to_address=to_address,
                value=str(value),
                gas_fee="0",  # Solana doesn't use gas fees
                status=TransactionStatus.PENDING
            )
            
        except Exception as e:
            self.logger.error(f"Failed to send transaction: {e}")
            raise TransactionError(f"Transaction failed: {e}")
    
    async def get_transaction_status(self, tx_hash: str) -> Transaction:
        """Get transaction status"""
        try:
            if not self.client:
                raise ConnectionError("Not connected to Solana network")
            
            # Get transaction
            tx_response = await self.client.get_transaction(
                tx_hash,
                encoding="jsonParsed",
                commitment=Confirmed
            )
            
            if not tx_response.value:
                return Transaction(
                    tx_hash=tx_hash,
                    from_address="",
                    to_address="",
                    value="0",
                    status=TransactionStatus.PENDING
                )
            
            tx_data = tx_response.value
            
            # Determine status
            if tx_data.transaction.meta.err is None:
                status = TransactionStatus.CONFIRMED
            else:
                status = TransactionStatus.FAILED
            
            # Extract information from transaction
            message = tx_data.transaction.message
            from_address = message.account_keys[0]
            to_address = message.account_keys[1] if len(message.account_keys) > 1 else ""
            
            # Calculate value from instruction
            value = "0"
            for instruction in message.instructions:
                if hasattr(instruction, 'program_id') and instruction.program_id == self.programs['system_program']:
                    # Simple transfer instruction
                    if hasattr(instruction, 'lamports'):
                        value = str(instruction.lamports / 1_000_000_000)
                        break
            
            return Transaction(
                tx_hash=tx_hash,
                from_address=str(from_address),
                to_address=to_address,
                value=value,
                status=status,
                block_number=tx_data.slot,
                confirmation_count=1  # Solana confirmation logic
            )
            
        except Exception as e:
            self.logger.error(f"Failed to get transaction status: {e}")
            raise TransactionError(f"Transaction status retrieval failed: {e}")
    
    async def get_block_height(self) -> int:
        """Get current slot number"""
        try:
            if not self.client:
                raise ConnectionError("Not connected to Solana network")
            
            slot = await self.client.get_slot()
            return slot
            
        except Exception as e:
            self.logger.error(f"Failed to get block height: {e}")
            raise BlockchainAdapterError(f"Block height retrieval failed: {e}")
    
    async def get_transaction_receipt(self, tx_hash: str) -> Dict[str, Any]:
        """Get transaction receipt"""
        try:
            if not self.client:
                raise ConnectionError("Not connected to Solana network")
            
            tx_response = await self.client.get_transaction(
                tx_hash,
                encoding="jsonParsed",
                commitment=Confirmed
            )
            
            if not tx_response.value:
                return {}
            
            tx_data = tx_response.value
            
            return {
                'transaction_hash': tx_hash,
                'slot': tx_data.slot,
                'signature': tx_data.transaction.signatures[0] if tx_data.transaction.signatures else None,
                'err': tx_data.transaction.meta.err,
                'fee': tx_data.transaction.meta.fee,
                'log_messages': tx_data.transaction.meta.log_messages
            }
            
        except Exception as e:
            self.logger.error(f"Failed to get transaction receipt: {e}")
            raise BlockchainAdapterError(f"Transaction receipt retrieval failed: {e}")
    
    async def create_wallet(self, wallet_type: WalletType = WalletType.SOFTWARE) -> Wallet:
        """Create new wallet"""
        try:
            # Generate new keypair
            keypair = Keypair()
            
            address = str(keypair.pubkey())
            private_key_b58 = keypair.secret_key().to_base58_string()
            
            # Store wallet
            self.connected_wallets[address] = {
                'private_key': private_key_b58,
                'wallet_type': wallet_type
            }
            
            wallet = Wallet(
                address=address,
                wallet_type=wallet_type,
                public_key=private_key_b58,
                is_connected=True
            )
            
            self.logger.info(f"Created new Solana wallet: {address}")
            return wallet
            
        except Exception as e:
            self.logger.error(f"Failed to create wallet: {e}")
            raise WalletError(f"Wallet creation failed: {e}")
    
    async def import_wallet(self, private_key: str, wallet_type: WalletType) -> Wallet:
        """Import wallet from private key"""
        try:
            # Import keypair from base58 private key
            keypair = Keypair.from_bytes(private_key.encode())
            
            address = str(keypair.pubkey())
            private_key_b58 = keypair.secret_key().to_base58_string()
            
            # Store wallet
            self.connected_wallets[address] = {
                'private_key': private_key_b58,
                'wallet_type': wallet_type
            }
            
            wallet = Wallet(
                address=address,
                wallet_type=wallet_type,
                public_key=private_key_b58,
                is_connected=True
            )
            
            self.logger.info(f"Imported Solana wallet: {address}")
            return wallet
            
        except Exception as e:
            self.logger.error(f"Failed to import wallet: {e}")
            raise WalletError(f"Wallet import failed: {e}")
    
    async def connect_wallet(self, wallet_type: WalletType, **kwargs) -> Wallet:
        """Connect to existing wallet (Solflare, Phantom, etc.)"""
        try:
            if wallet_type == WalletType.WEB3_CONNECTOR:
                address = kwargs.get('address')
                if not address:
                    raise ValueError("Address required for web3 connector")
                
                try:
                    pubkey = Pubkey.from_string(address)
                except ValueError:
                    raise ValueError("Invalid Solana address")
                
                wallet = Wallet(
                    address=str(pubkey),
                    wallet_type=wallet_type,
                    public_key="",  # Not available from web3 connector
                    is_connected=True
                )
                
                self.connected_wallets[str(pubkey)] = {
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
        """Bridge tokens using Solana bridges"""
        try:
            # Simplified bridge implementation using Wormhole
            if target_chain.lower() in ['ethereum', 'bsc', 'polygon']:
                # This would use Wormhole bridge
                bridge_tx = BridgeTransaction(
                    tx_hash="",
                    source_chain="solana",
                    target_chain=target_chain,
                    amount=amount,
                    token_address=token_address,
                    status=TransactionStatus.PENDING,
                    bridge_contract=str(self.programs['bridge_program'])
                )
                
                # In practice, you'd implement the actual bridge logic here
                bridge_tx.tx_hash = "5" + "0" * 87  # Placeholder Solana signature
                
                self.logger.info(f"Initiated bridge from Solana to {target_chain}")
                return bridge_tx
            else:
                raise ValueError(f"Unsupported target chain: {target_chain}")
                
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
        return ["wormhole", "allbridge", "celer_bridge", "marinade"]
    
    async def call_contract_method(self, contract_address: str, method_name: str,
                                 params: List[Any], wallet: Optional[Wallet] = None) -> Any:
        """Call Solana program method (read-only)"""
        try:
            if not self.client:
                raise ConnectionError("Not connected to Solana network")
            
            # Get program account
            program_pubkey = Pubkey.from_string(contract_address)
            account_info = await self.client.get_account_info(program_pubkey)
            
            if not account_info.value:
                raise ValueError(f"Program not found: {contract_address}")
            
            # This is a simplified implementation
            # In practice, you'd decode the program data based on the program IDL
            self.logger.info(f"Called program method {method_name}")
            return {"success": True, "data": "Program called successfully"}
            
        except Exception as e:
            self.logger.error(f"Failed to call program method: {e}")
            raise BlockchainAdapterError(f"Program call failed: {e}")
    
    async def send_contract_transaction(self, contract_address: str, method_name: str,
                                      params: List[Any], wallet: Wallet) -> Transaction:
        """Send Solana program transaction"""
        try:
            if not self.client:
                raise ConnectionError("Not connected to Solana network")
            
            if wallet.address not in self.connected_wallets:
                raise WalletError("Wallet not connected")
            
            # Get keypair
            private_key_b58 = self.connected_wallets[wallet.address]['private_key']
            keypair = Keypair.from_bytes(private_key_b58.encode())
            
            # Create program instruction
            # This is a simplified example - actual implementation would vary by program
            program_pubkey = Pubkey.from_string(contract_address)
            
            # Get recent blockhash
            recent_blockhash = await self.client.get_latest_blockhash()
            
            # Create transaction with program instruction
            # This is placeholder logic - actual implementation would depend on the specific program
            instruction_data = json.dumps({
                'method': method_name,
                'params': params
            }).encode()
            
            # Send transaction
            tx_opts = TxOpts(
                skip_preflight=False,
                preflight_commitment=Processed
            )
            
            # This is simplified - you'd need to build actual program instructions
            self.logger.info(f"Sent program transaction to {contract_address}")
            
            # Placeholder transaction hash
            tx_hash = "5" + "0" * 87
            
            return Transaction(
                tx_hash=tx_hash,
                from_address=wallet.address,
                to_address=contract_address,
                value="0",
                status=TransactionStatus.PENDING
            )
            
        except Exception as e:
            self.logger.error(f"Failed to send program transaction: {e}")
            raise TransactionError(f"Program transaction failed: {e}")
    
    async def subscribe_to_address_transactions(self, address: str, callback: callable) -> str:
        """Subscribe to address transactions"""
        try:
            if not self.client:
                raise ConnectionError("Not connected to Solana network")
            
            try:
                pubkey = Pubkey.from_string(address)
            except ValueError:
                raise ValueError("Invalid Solana address")
            
            subscription_id = f"addr_{address}_{int(time.time())}"
            
            self.subscriptions[subscription_id] = {
                'type': 'address',
                'address': address,
                'pubkey': pubkey,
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
        """Validate Solana address format"""
        try:
            Pubkey.from_string(address)
            return True
        except ValueError:
            return False
    
    def estimate_transaction_fee(self, tx_data: Dict[str, Any]) -> str:
        """Estimate transaction fee in SOL"""
        try:
            # Solana has fixed transaction fees
            return "0.000005"  # ~5000 lamports
        except:
            return "0"
    
    async def _get_associated_token_address(self, wallet_address: str, token_mint: str) -> Pubkey:
        """Get associated token account address"""
        try:
            wallet_pubkey = Pubkey.from_string(wallet_address)
            token_pubkey = Pubkey.from_string(token_mint)
            
            # Calculate associated token account
            associated_token_program = self.programs['associated_token_program']
            program_id = self.programs['spl_token_program']
            
            # This is simplified - you'd need the actual PDA calculation
            from solders.instruction import Instruction
            from solders.system_program import get_associated_token_address_with_program_id
            
            return get_associated_token_address_with_program_id(
                wallet_pubkey,
                token_pubkey,
                program_id
            )
            
        except Exception as e:
            self.logger.error(f"Failed to get associated token address: {e}")
            raise ValueError(f"Invalid token account: {e}")
    
    async def swap_tokens(self, input_mint: str, output_mint: str, amount: str, 
                         min_amount_out: str, wallet: Wallet) -> Transaction:
        """Swap tokens using Jupiter aggregator"""
        try:
            # This would integrate with Jupiter API for token swaps
            # Simplified implementation
            
            self.logger.info(f"Swapping {amount} tokens from {input_mint} to {output_mint}")
            
            # Placeholder transaction hash
            tx_hash = "5" + "0" * 87
            
            return Transaction(
                tx_hash=tx_hash,
                from_address=wallet.address,
                to_address=self.programs['jupiter_program'].to_string(),
                value=amount,
                status=TransactionStatus.PENDING
            )
            
        except Exception as e:
            self.logger.error(f"Failed to swap tokens: {e}")
            raise BlockchainAdapterError(f"Token swap failed: {e}")
    
    async def stake_tokens(self, amount: str, wallet: Wallet) -> Transaction:
        """Stake SOL tokens"""
        try:
            # This would integrate with stake program
            # Simplified implementation
            
            self.logger.info(f"Staking {amount} SOL tokens")
            
            # Placeholder transaction hash
            tx_hash = "5" + "0" * 87
            
            return Transaction(
                tx_hash=tx_hash,
                from_address=wallet.address,
                to_address="Stake11111111111111111111111111111111111111",  # Stake program
                value=amount,
                status=TransactionStatus.PENDING
            )
            
        except Exception as e:
            self.logger.error(f"Failed to stake tokens: {e}")
            raise BlockchainAdapterError(f"Token staking failed: {e}")