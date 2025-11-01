"""
Blacklist and Whitelist Management System
Manages dynamic blacklists and whitelists for fraud prevention
"""
import json
import time
from typing import Dict, List, Set, Optional, Any, Tuple
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict
from enum import Enum
import asyncio
import logging
from collections import defaultdict, deque
import hashlib

import aioredis
from kafka import KafkaProducer, KafkaConsumer

from config.config import get_list_management_config

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class ListType(Enum):
    """List types"""
    BLACKLIST = "blacklist"
    WHITELIST = "whitelist"


class EntryType(Enum):
    """Entry types in lists"""
    IP_ADDRESS = "ip_address"
    USER_ID = "user_id"
    DEVICE_ID = "device_id"
    EMAIL = "email"
    PHONE = "phone"
    CREDIT_CARD = "credit_card"
    BANK_ACCOUNT = "bank_account"
    MERCHANT_ID = "merchant_id"
    LOCATION = "location"
    PATTERN = "pattern"


class EntryStatus(Enum):
    """Entry status"""
    ACTIVE = "active"
    INACTIVE = "inactive"
    PENDING = "pending"
    EXPIRED = "expired"


@dataclass
class ListEntry:
    """Individual list entry"""
    entry_id: str
    entry_type: EntryType
    value: str
    list_type: ListType
    status: EntryStatus
    reason: str
    confidence: float
    source: str
    created_at: datetime
    expires_at: Optional[datetime]
    last_seen: Optional[datetime]
    hit_count: int = 0
    metadata: Dict[str, Any] = None
    
    def __post_init__(self):
        if self.metadata is None:
            self.metadata = {}


class ListManager:
    """Manages blacklist and whitelist entries"""
    
    def __init__(self):
        self.config = get_list_management_config()
        self.redis_client = None
        self.kafka_producer = None
        self.entries = defaultdict(dict)  # {entry_type: {value: ListEntry}}
        self.hit_statistics = defaultdict(lambda: defaultdict(int))
        self.update_timestamps = {
            ListType.BLACKLIST: None,
            ListType.WHITELIST: None
        }
    
    async def initialize(self) -> None:
        """Initialize Redis and Kafka connections"""
        try:
            self.redis_client = aioredis.from_url(
                "redis://localhost:6379/0",
                encoding="utf-8",
                decode_responses=True
            )
            
            self.kafka_producer = KafkaProducer(
                bootstrap_servers=['localhost:9092'],
                value_serializer=lambda x: json.dumps(x).encode('utf-8')
            )
            
            # Load existing entries
            await self._load_entries()
            
            logger.info("List manager initialized")
            
        except Exception as e:
            logger.error(f"Error initializing list manager: {e}")
    
    async def _load_entries(self) -> None:
        """Load entries from Redis"""
        try:
            for list_type in ListType:
                for entry_type in EntryType:
                    key = f"list:{list_type.value}:{entry_type.value}"
                    entries_data = await self.redis_client.get(key)
                    
                    if entries_data:
                        entries_dict = json.loads(entries_data)
                        
                        for entry_id, entry_data in entries_dict.items():
                            entry = ListEntry(
                                entry_id=entry_id,
                                entry_type=EntryType(entry_data['entry_type']),
                                value=entry_data['value'],
                                list_type=ListType(entry_data['list_type']),
                                status=EntryStatus(entry_data['status']),
                                reason=entry_data['reason'],
                                confidence=entry_data['confidence'],
                                source=entry_data['source'],
                                created_at=datetime.fromisoformat(entry_data['created_at']),
                                expires_at=datetime.fromisoformat(entry_data['expires_at']) if entry_data['expires_at'] else None,
                                last_seen=datetime.fromisoformat(entry_data['last_seen']) if entry_data['last_seen'] else None,
                                hit_count=entry_data.get('hit_count', 0),
                                metadata=entry_data.get('metadata', {})
                            )
                            
                            self.entries[entry_type][entry.value] = entry
            
            logger.info(f"Loaded {sum(len(entries) for entries in self.entries.values())} list entries")
            
        except Exception as e:
            logger.error(f"Error loading entries: {e}")
    
    async def _save_entries(self) -> None:
        """Save entries to Redis"""
        try:
            for entry_type, entries_dict in self.entries.items():
                entries_data = {}
                
                for value, entry in entries_dict.items():
                    entries_data[entry.entry_id] = asdict(entry)
                    # Convert datetime objects to ISO format strings
                    entries_data[entry.entry_id]['created_at'] = entry.created_at.isoformat()
                    if entry.expires_at:
                        entries_data[entry.entry_id]['expires_at'] = entry.expires_at.isoformat()
                    if entry.last_seen:
                        entries_data[entry.entry_id]['last_seen'] = entry.last_seen.isoformat()
                
                key = f"list:{list(ListType)[0].value}:{entry_type.value}"  # Use BLACKLIST as default
                await self.redis_client.setex(
                    key,
                    self.config.BLACKLIST_UPDATE_INTERVAL,
                    json.dumps(entries_data)
                )
            
            logger.info("Entries saved to Redis")
            
        except Exception as e:
            logger.error(f"Error saving entries: {e}")
    
    def _generate_entry_id(self, entry_type: EntryType, value: str, 
                          list_type: ListType) -> str:
        """Generate unique entry ID"""
        content = f"{entry_type.value}:{value}:{list_type.value}"
        return hashlib.md5(content.encode()).hexdigest()[:16]
    
    async def add_entry(self, entry_type: EntryType, value: str, 
                       list_type: ListType, reason: str, confidence: float = 1.0,
                       source: str = "manual", expires_at: Optional[datetime] = None,
                       metadata: Optional[Dict[str, Any]] = None) -> bool:
        """Add an entry to blacklist or whitelist"""
        try:
            entry_id = self._generate_entry_id(entry_type, value, list_type)
            
            entry = ListEntry(
                entry_id=entry_id,
                entry_type=entry_type,
                value=value,
                list_type=list_type,
                status=EntryStatus.ACTIVE,
                reason=reason,
                confidence=confidence,
                source=source,
                created_at=datetime.now(),
                expires_at=expires_at,
                metadata=metadata or {}
            )
            
            # Add to local storage
            self.entries[entry_type][value] = entry
            
            # Store in Redis
            await self._save_entries()
            
            # Update timestamp
            self.update_timestamps[list_type] = datetime.now()
            
            # Publish event
            await self._publish_list_event({
                'action': 'add',
                'entry_id': entry_id,
                'entry_type': entry_type.value,
                'value': value,
                'list_type': list_type.value,
                'reason': reason,
                'confidence': confidence,
                'source': source,
                'timestamp': datetime.now().isoformat()
            })
            
            logger.info(f"Added {list_type.value} entry: {entry_type.value}={value}")
            return True
            
        except Exception as e:
            logger.error(f"Error adding entry: {e}")
            return False
    
    async def remove_entry(self, entry_type: EntryType, value: str, 
                          list_type: ListType) -> bool:
        """Remove an entry from blacklist or whitelist"""
        try:
            if value in self.entries[entry_type]:
                entry = self.entries[entry_type][value]
                
                # Remove from local storage
                del self.entries[entry_type][value]
                
                # Save changes
                await self._save_entries()
                
                # Update timestamp
                self.update_timestamps[list_type] = datetime.now()
                
                # Publish event
                await self._publish_list_event({
                    'action': 'remove',
                    'entry_id': entry.entry_id,
                    'entry_type': entry_type.value,
                    'value': value,
                    'list_type': list_type.value,
                    'timestamp': datetime.now().isoformat()
                })
                
                logger.info(f"Removed {list_type.value} entry: {entry_type.value}={value}")
                return True
            else:
                logger.warning(f"Entry not found: {entry_type.value}={value} in {list_type.value}")
                return False
                
        except Exception as e:
            logger.error(f"Error removing entry: {e}")
            return False
    
    def lookup_entry(self, entry_type: EntryType, value: str, 
                    list_type: ListType) -> Optional[ListEntry]:
        """Lookup an entry in blacklist or whitelist"""
        return self.entries[entry_type].get(value)
    
    def is_blacklisted(self, entry_type: EntryType, value: str) -> Tuple[bool, Optional[ListEntry]]:
        """Check if entry is blacklisted"""
        entry = self.lookup_entry(entry_type, value, ListType.BLACKLIST)
        if entry and entry.status == EntryStatus.ACTIVE:
            # Check if expired
            if entry.expires_at and datetime.now() > entry.expires_at:
                return False, None
            return True, entry
        return False, None
    
    def is_whitelisted(self, entry_type: EntryType, value: str) -> Tuple[bool, Optional[ListEntry]]:
        """Check if entry is whitelisted"""
        entry = self.lookup_entry(entry_type, value, ListType.WHITELIST)
        if entry and entry.status == EntryStatus.ACTIVE:
            # Check if expired
            if entry.expires_at and datetime.now() > entry.expires_at:
                return False, None
            return True, entry
        return False, None
    
    async def record_hit(self, entry_type: EntryType, value: str, 
                        list_type: ListType) -> None:
        """Record a hit for an entry"""
        try:
            entry = self.lookup_entry(entry_type, value, list_type)
            if entry:
                entry.hit_count += 1
                entry.last_seen = datetime.now()
                
                # Update hit statistics
                self.hit_statistics[list_type.value][entry_type.value] += 1
                
                # Save to Redis
                await self._save_entries()
                
                # Publish hit event if significant
                if entry.hit_count % 10 == 0:  # Every 10th hit
                    await self._publish_list_event({
                        'action': 'hit',
                        'entry_id': entry.entry_id,
                        'entry_type': entry_type.value,
                        'value': value,
                        'list_type': list_type.value,
                        'hit_count': entry.hit_count,
                        'timestamp': datetime.now().isoformat()
                    })
                
        except Exception as e:
            logger.error(f"Error recording hit: {e}")
    
    async def update_entry_status(self, entry_type: EntryType, value: str, 
                                 list_type: ListType, status: EntryStatus) -> bool:
        """Update entry status"""
        try:
            entry = self.lookup_entry(entry_type, value, list_type)
            if entry:
                old_status = entry.status
                entry.status = status
                
                # Save changes
                await self._save_entries()
                
                # Publish event
                await self._publish_list_event({
                    'action': 'status_update',
                    'entry_id': entry.entry_id,
                    'entry_type': entry_type.value,
                    'value': value,
                    'list_type': list_type.value,
                    'old_status': old_status.value,
                    'new_status': status.value,
                    'timestamp': datetime.now().isoformat()
                })
                
                logger.info(f"Updated entry status: {entry_type.value}={value} "
                          f"from {old_status.value} to {status.value}")
                return True
            return False
            
        except Exception as e:
            logger.error(f"Error updating entry status: {e}")
            return False
    
    async def bulk_import(self, entries_data: List[Dict[str, Any]], 
                         list_type: ListType) -> Dict[str, int]:
        """Bulk import entries from data"""
        results = {'added': 0, 'updated': 0, 'failed': 0, 'skipped': 0}
        
        for entry_data in entries_data:
            try:
                entry_type = EntryType(entry_data['entry_type'])
                value = entry_data['value']
                reason = entry_data['reason']
                confidence = entry_data.get('confidence', 1.0)
                source = entry_data.get('source', 'bulk_import')
                expires_at = None
                
                if 'expires_at' in entry_data:
                    expires_at = datetime.fromisoformat(entry_data['expires_at'])
                
                # Check if entry exists
                existing_entry = self.lookup_entry(entry_type, value, list_type)
                
                if existing_entry:
                    # Update existing entry
                    await self.update_entry_status(entry_type, value, list_type, EntryStatus.ACTIVE)
                    results['updated'] += 1
                else:
                    # Add new entry
                    success = await self.add_entry(
                        entry_type, value, list_type, reason, confidence, source, expires_at
                    )
                    if success:
                        results['added'] += 1
                    else:
                        results['failed'] += 1
                        
            except Exception as e:
                logger.error(f"Error importing entry: {e}")
                results['failed'] += 1
        
        logger.info(f"Bulk import completed: {results}")
        return results
    
    async def cleanup_expired_entries(self) -> Dict[str, int]:
        """Clean up expired entries"""
        current_time = datetime.now()
        cleaned = {'blacklist': 0, 'whitelist': 0}
        
        for entry_type, entries_dict in self.entries.items():
            expired_entries = []
            
            for value, entry in entries_dict.items():
                if (entry.expires_at and current_time > entry.expires_at and 
                    entry.status == EntryStatus.ACTIVE):
                    expired_entries.append((entry_type, value, entry.list_type))
            
            # Remove expired entries
            for entry_type, value, list_type in expired_entries:
                await self.update_entry_status(entry_type, value, list_type, EntryStatus.EXPIRED)
                cleaned[list_type.value] += 1
        
        if cleaned['blacklist'] > 0 or cleaned['whitelist'] > 0:
            logger.info(f"Cleaned up expired entries: {cleaned}")
        
        return cleaned
    
    def get_list_statistics(self) -> Dict[str, Any]:
        """Get statistics for all lists"""
        stats = {
            'total_entries': 0,
            'by_type': {},
            'by_list_type': {},
            'by_status': {},
            'hit_statistics': dict(self.hit_statistics),
            'recent_updates': {
                list_type.value: timestamp.isoformat() if timestamp else None
                for list_type, timestamp in self.update_timestamps.items()
            }
        }
        
        for entry_type, entries_dict in self.entries.items():
            type_stats = stats['by_type'].setdefault(entry_type.value, {
                'count': 0,
                'active': 0,
                'expired': 0,
                'inactive': 0
            })
            
            for entry in entries_dict.values():
                stats['total_entries'] += 1
                type_stats['count'] += 1
                
                list_type_stats = stats['by_list_type'].setdefault(entry.list_type.value, 0)
                stats['by_list_type'][entry.list_type.value] = list_type_stats + 1
                
                status_stats = stats['by_status'].setdefault(entry.status.value, 0)
                stats['by_status'][entry.status.value] = status_stats + 1
                
                if entry.status == EntryStatus.ACTIVE:
                    type_stats['active'] += 1
                elif entry.status == EntryStatus.EXPIRED:
                    type_stats['expired'] += 1
                else:
                    type_stats['inactive'] += 1
        
        return stats
    
    def search_entries(self, query: str, list_type: Optional[ListType] = None,
                      entry_type: Optional[EntryType] = None,
                      status: Optional[EntryStatus] = None) -> List[ListEntry]:
        """Search for entries matching criteria"""
        results = []
        
        for current_entry_type, entries_dict in self.entries.items():
            if entry_type and current_entry_type != entry_type:
                continue
            
            for entry in entries_dict.values():
                if list_type and entry.list_type != list_type:
                    continue
                
                if status and entry.status != status:
                    continue
                
                # Simple text search in value and reason
                if (query.lower() in entry.value.lower() or 
                    query.lower() in entry.reason.lower()):
                    results.append(entry)
        
        return sorted(results, key=lambda x: x.created_at, reverse=True)
    
    async def _publish_list_event(self, event_data: Dict[str, Any]) -> None:
        """Publish list event to Kafka"""
        try:
            if self.kafka_producer:
                self.kafka_producer.send('fraud-lists', event_data)
                self.kafka_producer.flush()
                
        except Exception as e:
            logger.error(f"Error publishing list event: {e}")
    
    async def export_list(self, list_type: ListType, 
                         format_type: str = 'json') -> str:
        """Export list to file or string"""
        try:
            entries_data = []
            
            for entry_type, entries_dict in self.entries.items():
                for entry in entries_dict.values():
                    if entry.list_type == list_type:
                        entries_data.append(asdict(entry))
            
            if format_type == 'json':
                return json.dumps(entries_data, indent=2, default=str)
            elif format_type == 'csv':
                # Simple CSV export
                import csv
                import io
                
                output = io.StringIO()
                writer = csv.writer(output)
                
                # Header
                writer.writerow(['entry_id', 'entry_type', 'value', 'list_type', 'status', 
                               'reason', 'confidence', 'source', 'created_at', 'expires_at'])
                
                # Data
                for entry in entries_data:
                    writer.writerow([
                        entry['entry_id'], entry['entry_type'], entry['value'],
                        entry['list_type'], entry['status'], entry['reason'],
                        entry['confidence'], entry['source'],
                        entry['created_at'], entry.get('expires_at', '')
                    ])
                
                return output.getvalue()
            else:
                raise ValueError(f"Unsupported format: {format_type}")
                
        except Exception as e:
            logger.error(f"Error exporting list: {e}")
            return ""


class DynamicListManager:
    """Manages dynamic list updates and intelligence"""
    
    def __init__(self, list_manager: ListManager):
        self.list_manager = list_manager
        self.patterns = defaultdict(list)  # Pattern-based blacklisting
        self.confidence_thresholds = {
            ListType.BLACKLIST: 0.7,
            ListType.WHITELIST: 0.9
        }
    
    async def auto_blacklist_high_risk_users(self, risk_assessments: List[Dict[str, Any]]) -> int:
        """Automatically blacklist users with consistently high risk"""
        blacklisted_count = 0
        
        # Group by user
        user_assessments = defaultdict(list)
        for assessment in risk_assessments:
            user_id = assessment['user_id']
            user_assessments[user_id].append(assessment)
        
        for user_id, assessments in user_assessments.items():
            # Calculate average risk score
            scores = [a.get('overall_score', 0) for a in assessments]
            avg_score = sum(scores) / len(scores) if scores else 0
            
            # Check if consistently high risk
            high_risk_count = len([s for s in scores if s >= 80])
            consistency_ratio = high_risk_count / len(scores) if scores else 0
            
            # Auto-blacklist criteria
            if (avg_score >= 85 and len(scores) >= 5 and 
                consistency_ratio >= 0.6):
                
                success = await self.list_manager.add_entry(
                    EntryType.USER_ID, user_id, ListType.BLACKLIST,
                    reason=f"Auto-blacklisted: High risk consistency ({consistency_ratio:.2f})",
                    confidence=min(0.9, avg_score / 100),
                    source="auto_risk_analysis"
                )
                
                if success:
                    blacklisted_count += 1
                    logger.info(f"Auto-blacklisted user {user_id} "
                              f"(avg_score: {avg_score:.1f}, consistency: {consistency_ratio:.2f})")
        
        return blacklisted_count
    
    async def auto_whitelist_verified_users(self, verification_data: List[Dict[str, Any]]) -> int:
        """Automatically whitelist verified users"""
        whitelisted_count = 0
        
        for verification in verification_data:
            if (verification.get('verification_status') == 'verified' and
                verification.get('confidence', 0) >= 0.95):
                
                user_id = verification['user_id']
                success = await self.list_manager.add_entry(
                    EntryType.USER_ID, user_id, ListType.WHITELIST,
                    reason=f"Auto-whitelisted: Verified user",
                    confidence=verification['confidence'],
                    source="auto_verification"
                )
                
                if success:
                    whitelisted_count += 1
        
        return whitelisted_count
    
    async def detect_pattern_based_blacklist(self, pattern_matches: List[Dict[str, Any]]) -> int:
        """Detect patterns and add to blacklist"""
        blacklisted_count = 0
        
        # Group by pattern type
        patterns_by_type = defaultdict(list)
        for match in pattern_matches:
            pattern_type = match.get('pattern_type', 'unknown')
            patterns_by_type[pattern_type].append(match)
        
        for pattern_type, matches in patterns_by_type.items():
            if len(matches) >= 10:  # Need sufficient occurrences
                # Create pattern fingerprint
                pattern_fingerprint = self._create_pattern_fingerprint(matches)
                
                success = await self.list_manager.add_entry(
                    EntryType.PATTERN, pattern_fingerprint, ListType.BLACKLIST,
                    reason=f"Auto-blacklisted pattern: {pattern_type}",
                    confidence=min(0.9, len(matches) / 20),
                    source="pattern_analysis"
                )
                
                if success:
                    blacklisted_count += 1
                    logger.info(f"Auto-blacklisted pattern {pattern_type} "
                              f"({len(matches)} occurrences)")
        
        return blacklisted_count
    
    def _create_pattern_fingerprint(self, matches: List[Dict[str, Any]]) -> str:
        """Create a fingerprint for a pattern"""
        # Simplified pattern fingerprinting
        pattern_data = {
            'type': matches[0].get('pattern_type', 'unknown'),
            'characteristics': {}
        }
        
        for match in matches:
            for key, value in match.items():
                if key not in ['pattern_id', 'pattern_type', 'timestamp']:
                    if isinstance(value, (str, int, float)):
                        if key not in pattern_data['characteristics']:
                            pattern_data['characteristics'][key] = []
                        pattern_data['characteristics'][key].append(value)
        
        # Create hash-based fingerprint
        pattern_str = json.dumps(pattern_data, sort_keys=True)
        return hashlib.md5(pattern_str.encode()).hexdigest()[:16]
    
    def get_intelligence_report(self) -> Dict[str, Any]:
        """Get intelligence report on list management"""
        stats = self.list_manager.get_list_statistics()
        
        return {
            'list_statistics': stats,
            'pattern_analysis': {
                'detected_patterns': len(self.patterns),
                'patterns_by_type': dict(self.patterns)
            },
            'auto_actions': {
                'auto_blacklist_candidates': len([
                    entry for entry in self.list_manager.entries.get(EntryType.USER_ID, {}).values()
                    if entry.source == 'auto_risk_analysis'
                ]),
                'auto_whitelist_candidates': len([
                    entry for entry in self.list_manager.entries.get(EntryType.USER_ID, {}).values()
                    if entry.source == 'auto_verification'
                ])
            },
            'confidence_thresholds': self.confidence_thresholds
        }


# Example usage and testing
if __name__ == "__main__":
    async def test_list_management():
        """Test the list management system"""
        # Initialize managers
        list_manager = ListManager()
        dynamic_manager = DynamicListManager(list_manager)
        
        await list_manager.initialize()
        
        # Test adding entries
        await list_manager.add_entry(
            EntryType.IP_ADDRESS, "192.168.1.100", ListType.BLACKLIST,
            reason="Known fraudulent IP", confidence=0.9, source="manual"
        )
        
        await list_manager.add_entry(
            EntryType.USER_ID, "user_123", ListType.WHITELIST,
            reason="Verified user", confidence=0.95, source="manual"
        )
        
        # Test lookup
        is_blacklisted, entry = list_manager.is_blacklisted(EntryType.IP_ADDRESS, "192.168.1.100")
        print(f"IP 192.168.1.100 blacklisted: {is_blacklisted}")
        
        # Test hit recording
        await list_manager.record_hit(EntryType.IP_ADDRESS, "192.168.1.100", ListType.BLACKLIST)
        
        # Get statistics
        stats = list_manager.get_list_statistics()
        print(f"List statistics: {stats}")
        
        # Search entries
        results = list_manager.search_entries("fraudulent")
        print(f"Search results: {len(results)} entries found")
    
    # Run test
    # asyncio.run(test_list_management())