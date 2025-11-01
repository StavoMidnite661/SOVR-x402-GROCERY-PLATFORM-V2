"""
Geolocation and Device Fingerprinting System
Analyzes location and device patterns for fraud detection
"""
import hashlib
import json
import time
from typing import Dict, List, Tuple, Optional, Any, Set
from datetime import datetime, timedelta
from dataclasses import dataclass, asdict
from enum import Enum
import asyncio
import logging
from collections import defaultdict, deque
import uuid

import aioredis
from user_agents import parse as parse_user_agent

from config.config import get_geolocation_config

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class LocationRisk(Enum):
    """Location risk levels"""
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class DeviceRisk(Enum):
    """Device risk levels"""
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    SUSPICIOUS = "suspicious"


@dataclass
class LocationData:
    """Geolocation data"""
    latitude: float
    longitude: float
    accuracy: float
    timestamp: datetime
    ip_address: str
    country: str = ""
    region: str = ""
    city: str = ""
    timezone: str = ""
    risk_level: LocationRisk = LocationRisk.LOW
    metadata: Dict[str, Any] = None
    
    def __post_init__(self):
        if self.metadata is None:
            self.metadata = {}


@dataclass
class DeviceData:
    """Device fingerprinting data"""
    device_id: str
    user_agent: str
    browser: str
    browser_version: str
    os: str
    os_version: str
    device_type: str
    screen_resolution: str
    language: str
    timezone: str
    plugins: List[str]
    cookies_enabled: bool
    javascript_enabled: bool
    risk_level: DeviceRisk = DeviceRisk.LOW
    metadata: Dict[str, Any] = None
    
    def __post_init__(self):
        if self.metadata is None:
            self.metadata = {}


@dataclass
class LocationAnalysis:
    """Location analysis result"""
    analysis_id: str
    transaction_id: str
    user_id: str
    current_location: LocationData
    historical_locations: List[LocationData]
    distance_analysis: Dict[str, float]
    risk_factors: List[str]
    overall_risk: LocationRisk
    confidence: float
    recommendations: List[str]
    timestamp: datetime


@dataclass
class DeviceAnalysis:
    """Device analysis result"""
    analysis_id: str
    transaction_id: str
    user_id: str
    current_device: DeviceData
    historical_devices: List[DeviceData]
    uniqueness_score: float
    risk_factors: List[str]
    overall_risk: DeviceRisk
    confidence: float
    recommendations: List[str]
    timestamp: datetime


class GeoLocationAnalyzer:
    """Analyzes geolocation data for fraud detection"""
    
    def __init__(self):
        self.config = get_geolocation_config()
        self.user_locations = defaultdict(list)
        self.risk_countries = set(self.config.RISK_COUNTRIES)
        
        # Predefined high-risk coordinates (simplified)
        self.high_risk_locations = {
            'known_fraud_hubs': [
                (40.7128, -74.0060),  # New York area (example)
                (51.5074, -0.1276),   # London (example)
                # Add more as needed
            ]
        }
        
        # Country risk mapping (simplified)
        self.country_risk = {
            'US': 'low', 'CA': 'low', 'GB': 'low', 'DE': 'low',
            'FR': 'low', 'AU': 'low', 'JP': 'low', 'KR': 'low',
            'CN': 'medium', 'RU': 'high', 'BR': 'medium', 'IN': 'medium',
            'AF': 'critical', 'KP': 'critical', 'IR': 'critical'
        }
    
    def analyze_location(self, transaction_id: str, user_id: str, 
                       location_data: Dict[str, Any], 
                       ip_address: str) -> LocationAnalysis:
        """Analyze location for fraud detection"""
        try:
            # Create location data object
            current_location = LocationData(
                latitude=location_data['latitude'],
                longitude=location_data['longitude'],
                accuracy=location_data.get('accuracy', 0),
                timestamp=datetime.now(),
                ip_address=ip_address,
                country=location_data.get('country', ''),
                region=location_data.get('region', ''),
                city=location_data.get('city', ''),
                timezone=location_data.get('timezone', ''),
                metadata=location_data.get('metadata', {})
            )
            
            # Get historical locations for user
            historical_locations = self.user_locations.get(user_id, [])
            
            # Perform distance analysis
            distance_analysis = self._analyze_distance_patterns(
                user_id, current_location, historical_locations
            )
            
            # Identify risk factors
            risk_factors = self._identify_location_risk_factors(
                current_location, historical_locations, distance_analysis
            )
            
            # Calculate overall risk
            overall_risk = self._calculate_location_risk(current_location, risk_factors)
            
            # Generate recommendations
            recommendations = self._generate_location_recommendations(risk_factors, overall_risk)
            
            # Store current location
            self.user_locations[user_id].append(current_location)
            
            # Clean old locations (keep last 100)
            if len(self.user_locations[user_id]) > 100:
                self.user_locations[user_id] = self.user_locations[user_id][-100:]
            
            return LocationAnalysis(
                analysis_id=f"loc_{transaction_id}_{int(time.time())}",
                transaction_id=transaction_id,
                user_id=user_id,
                current_location=current_location,
                historical_locations=historical_locations[-10:],  # Last 10
                distance_analysis=distance_analysis,
                risk_factors=risk_factors,
                overall_risk=overall_risk,
                confidence=self._calculate_location_confidence(current_location, historical_locations),
                recommendations=recommendations,
                timestamp=datetime.now()
            )
            
        except Exception as e:
            logger.error(f"Error analyzing location: {e}")
            
            # Return default analysis on error
            return LocationAnalysis(
                analysis_id=f"loc_{transaction_id}_error",
                transaction_id=transaction_id,
                user_id=user_id,
                current_location=LocationData(
                    latitude=0, longitude=0, accuracy=0,
                    timestamp=datetime.now(), ip_address=ip_address
                ),
                historical_locations=[],
                distance_analysis={},
                risk_factors=["analysis_error"],
                overall_risk=LocationRisk.HIGH,
                confidence=0.1,
                recommendations=["Manual review required"],
                timestamp=datetime.now()
            )
    
    def _analyze_distance_patterns(self, user_id: str, current_location: LocationData,
                                 historical_locations: List[LocationData]) -> Dict[str, float]:
        """Analyze distance patterns from historical data"""
        if not historical_locations:
            return {'distance_from_previous': 0, 'max_distance_24h': 0}
        
        distances = []
        
        # Calculate distances from historical locations
        for hist_location in historical_locations[-10:]:  # Last 10 locations
            distance = self._calculate_distance(
                current_location.latitude, current_location.longitude,
                hist_location.latitude, hist_location.longitude
            )
            distances.append(distance)
        
        # Time-based analysis
        recent_cutoff = datetime.now() - timedelta(hours=24)
        recent_distances = []
        
        for hist_location in historical_locations:
            if hist_location.timestamp >= recent_cutoff:
                distance = self._calculate_distance(
                    current_location.latitude, current_location.longitude,
                    hist_location.latitude, hist_location.longitude
                )
                recent_distances.append(distance)
        
        return {
            'distance_from_previous': distances[-1] if distances else 0,
            'max_distance_24h': max(recent_distances) if recent_distances else 0,
            'average_distance_24h': sum(recent_distances) / len(recent_distances) if recent_distances else 0,
            'distance_variance': self._calculate_variance(distances) if distances else 0
        }
    
    def _calculate_distance(self, lat1: float, lon1: float, lat2: float, lon2: float) -> float:
        """Calculate distance between two points using Haversine formula"""
        import math
        
        R = 6371  # Earth's radius in kilometers
        
        lat1_rad = math.radians(lat1)
        lon1_rad = math.radians(lon1)
        lat2_rad = math.radians(lat2)
        lon2_rad = math.radians(lon2)
        
        dlat = lat2_rad - lat1_rad
        dlon = lon2_rad - lon1_rad
        
        a = math.sin(dlat/2)**2 + math.cos(lat1_rad) * math.cos(lat2_rad) * math.sin(dlon/2)**2
        c = 2 * math.atan2(math.sqrt(a), math.sqrt(1-a))
        
        return R * c
    
    def _calculate_variance(self, values: List[float]) -> float:
        """Calculate variance of values"""
        if len(values) < 2:
            return 0
        
        mean = sum(values) / len(values)
        variance = sum((x - mean)**2 for x in values) / len(values)
        return variance
    
    def _identify_location_risk_factors(self, current_location: LocationData,
                                      historical_locations: List[LocationData],
                                      distance_analysis: Dict[str, float]) -> List[str]:
        """Identify location-based risk factors"""
        risk_factors = []
        
        # Country-based risk
        country_risk = self.country_risk.get(current_location.country.lower(), 'medium')
        if country_risk == 'high':
            risk_factors.append("high_risk_country")
        elif country_risk == 'critical':
            risk_factors.append("critical_risk_country")
        
        # Distance-based anomalies
        max_distance_24h = distance_analysis.get('max_distance_24h', 0)
        if max_distance_24h > self.config.UNUSUAL_LOCATION_THRESHOLD:
            risk_factors.append("unusual_distance_travel")
        
        # Impossible travel (speed-based)
        if len(historical_locations) > 0:
            prev_location = historical_locations[-1]
            time_diff = (current_location.timestamp - prev_location.timestamp).total_seconds() / 3600  # hours
            distance = distance_analysis.get('distance_from_previous', 0)
            
            # Assume max travel speed of 1000 km/h (commercial flight)
            if time_diff > 0 and distance / time_diff > 1000:
                risk_factors.append("impossible_travel_speed")
        
        # Location frequency analysis
        unique_locations_24h = len(set(
            (loc.latitude, loc.longitude) for loc in historical_locations
            if (current_location.timestamp - loc.timestamp).total_seconds() < 86400
        ))
        
        if unique_locations_24h > 10:
            risk_factors.append("too_many_locations_24h")
        
        # Coordinate precision analysis
        if current_location.accuracy > 1000:  # GPS accuracy > 1km
            risk_factors.append("low_gps_accuracy")
        
        return risk_factors
    
    def _calculate_location_risk(self, current_location: LocationData,
                               risk_factors: List[str]) -> LocationRisk:
        """Calculate overall location risk level"""
        risk_score = 0
        
        for factor in risk_factors:
            if factor == "critical_risk_country":
                risk_score += 50
            elif factor == "high_risk_country":
                risk_score += 30
            elif factor == "impossible_travel_speed":
                risk_score += 40
            elif factor == "unusual_distance_travel":
                risk_score += 25
            elif factor == "too_many_locations_24h":
                risk_score += 20
            elif factor == "low_gps_accuracy":
                risk_score += 15
        
        # Determine risk level
        if risk_score >= 80:
            return LocationRisk.CRITICAL
        elif risk_score >= 60:
            return LocationRisk.HIGH
        elif risk_score >= 30:
            return LocationRisk.MEDIUM
        else:
            return LocationRisk.LOW
    
    def _calculate_location_confidence(self, current_location: LocationData,
                                     historical_locations: List[LocationData]) -> float:
        """Calculate confidence in location analysis"""
        confidence = 1.0
        
        # GPS accuracy affects confidence
        if current_location.accuracy > 1000:
            confidence -= 0.3
        elif current_location.accuracy > 100:
            confidence -= 0.1
        
        # More historical data increases confidence
        if len(historical_locations) < 5:
            confidence -= 0.2
        
        # IP address quality affects confidence
        if current_location.ip_address.startswith(('192.168.', '10.', '172.')):
            confidence -= 0.4  # Private IP, less reliable
        
        return max(0.1, min(1.0, confidence))
    
    def _generate_location_recommendations(self, risk_factors: List[str],
                                         risk_level: LocationRisk) -> List[str]:
        """Generate recommendations based on location analysis"""
        recommendations = []
        
        if "critical_risk_country" in risk_factors:
            recommendations.append("Verify customer identity and location")
            recommendations.append("Require additional authentication")
        
        if "impossible_travel_speed" in risk_factors:
            recommendations.append("Flag for manual review - impossible travel")
            recommendations.append("Verify with customer directly")
        
        if "unusual_distance_travel" in risk_factors:
            recommendations.append("Review transaction for unusual travel pattern")
            recommendations.append("Consider velocity limits")
        
        if "too_many_locations_24h" in risk_factors:
            recommendations.append("Monitor for location spoofing")
            recommendations.append("Review device consistency")
        
        if risk_level in [LocationRisk.HIGH, LocationRisk.CRITICAL]:
            recommendations.append("Consider blocking transaction")
            recommendations.append("Escalate to fraud team")
        
        return recommendations
    
    def get_user_location_profile(self, user_id: str) -> Dict[str, Any]:
        """Get comprehensive location profile for user"""
        locations = self.user_locations.get(user_id, [])
        
        if not locations:
            return {'user_id': user_id, 'status': 'no_location_data'}
        
        # Calculate statistics
        latitudes = [loc.latitude for loc in locations]
        longitudes = [loc.longitude for loc in locations]
        
        # Recent activity (last 7 days)
        recent_cutoff = datetime.now() - timedelta(days=7)
        recent_locations = [loc for loc in locations if loc.timestamp > recent_cutoff]
        
        return {
            'user_id': user_id,
            'total_locations': len(locations),
            'unique_locations': len(set((loc.latitude, loc.longitude) for loc in locations)),
            'geographic_spread': {
                'latitude_range': [min(latitudes), max(latitudes)],
                'longitude_range': [min(longitudes), max(longitudes)],
                'center_point': [sum(latitudes)/len(latitudes), sum(longitudes)/len(longitudes)]
            },
            'recent_activity': {
                'last_7_days_count': len(recent_locations),
                'last_location': {
                    'latitude': locations[-1].latitude,
                    'longitude': locations[-1].longitude,
                    'timestamp': locations[-1].timestamp.isoformat(),
                    'country': locations[-1].country
                }
            },
            'risk_assessment': {
                'countries_visited': list(set(loc.country for loc in locations if loc.country)),
                'high_risk_locations_visited': len([
                    loc for loc in locations 
                    if self.country_risk.get(loc.country.lower(), 'medium') in ['high', 'critical']
                ])
            }
        }


class DeviceFingerprintAnalyzer:
    """Analyzes device fingerprints for fraud detection"""
    
    def __init__(self):
        self.user_devices = defaultdict(list)
        self.suspicious_device_patterns = []
        
        # Common user agent patterns
        self.common_browsers = ['Chrome', 'Firefox', 'Safari', 'Edge']
        self.common_os = ['Windows', 'macOS', 'Linux', 'iOS', 'Android']
    
    def analyze_device(self, transaction_id: str, user_id: str,
                     device_info: Dict[str, Any]) -> DeviceAnalysis:
        """Analyze device for fraud detection"""
        try:
            # Parse user agent
            user_agent_string = device_info.get('user_agent', '')
            user_agent = parse_user_agent(user_agent_string)
            
            # Create device data object
            current_device = DeviceData(
                device_id=device_info.get('device_id', str(uuid.uuid4())),
                user_agent=user_agent_string,
                browser=user_agent.browser.family or 'Unknown',
                browser_version=user_agent.browser.version_string or 'Unknown',
                os=user_agent.os.family or 'Unknown',
                os_version=user_agent.os.version_string or 'Unknown',
                device_type=device_info.get('device_type', 'Unknown'),
                screen_resolution=device_info.get('screen_resolution', ''),
                language=device_info.get('language', ''),
                timezone=device_info.get('timezone', ''),
                plugins=device_info.get('plugins', []),
                cookies_enabled=device_info.get('cookies_enabled', True),
                javascript_enabled=device_info.get('javascript_enabled', True),
                metadata=device_info.get('metadata', {})
            )
            
            # Get historical devices for user
            historical_devices = self.user_devices.get(user_id, [])
            
            # Calculate uniqueness score
            uniqueness_score = self._calculate_uniqueness_score(
                current_device, historical_devices
            )
            
            # Identify risk factors
            risk_factors = self._identify_device_risk_factors(
                current_device, historical_devices, uniqueness_score
            )
            
            # Calculate overall risk
            overall_risk = self._calculate_device_risk(current_device, risk_factors)
            
            # Generate recommendations
            recommendations = self._generate_device_recommendations(risk_factors, overall_risk)
            
            # Store current device
            self.user_devices[user_id].append(current_device)
            
            # Clean old devices (keep last 50)
            if len(self.user_devices[user_id]) > 50:
                self.user_devices[user_id] = self.user_devices[user_id][-50:]
            
            return DeviceAnalysis(
                analysis_id=f"dev_{transaction_id}_{int(time.time())}",
                transaction_id=transaction_id,
                user_id=user_id,
                current_device=current_device,
                historical_devices=historical_devices[-5:],  # Last 5
                uniqueness_score=uniqueness_score,
                risk_factors=risk_factors,
                overall_risk=overall_risk,
                confidence=self._calculate_device_confidence(current_device, historical_devices),
                recommendations=recommendations,
                timestamp=datetime.now()
            )
            
        except Exception as e:
            logger.error(f"Error analyzing device: {e}")
            
            # Return default analysis on error
            return DeviceAnalysis(
                analysis_id=f"dev_{transaction_id}_error",
                transaction_id=transaction_id,
                user_id=user_id,
                current_device=DeviceData(
                    device_id="error_device",
                    user_agent="",
                    browser="Unknown",
                    browser_version="",
                    os="Unknown",
                    os_version="",
                    device_type="Unknown",
                    screen_resolution="",
                    language="",
                    timezone="",
                    plugins=[],
                    cookies_enabled=True,
                    javascript_enabled=True
                ),
                historical_devices=[],
                uniqueness_score=0.5,
                risk_factors=["analysis_error"],
                overall_risk=DeviceRisk.HIGH,
                confidence=0.1,
                recommendations=["Manual review required"],
                timestamp=datetime.now()
            )
    
    def _calculate_uniqueness_score(self, current_device: DeviceData,
                                  historical_devices: List[DeviceData]) -> float:
        """Calculate how unique the device is compared to user's history"""
        if not historical_devices:
            return 1.0  # New device, very unique
        
        similarity_scores = []
        
        for hist_device in historical_devices[-10:]:  # Compare with last 10
            similarity = self._calculate_device_similarity(current_device, hist_device)
            similarity_scores.append(similarity)
        
        # Average similarity (higher similarity = less unique)
        avg_similarity = sum(similarity_scores) / len(similarity_scores)
        
        # Convert to uniqueness score (1 - similarity)
        uniqueness = 1 - avg_similarity
        
        return max(0, min(1, uniqueness))
    
    def _calculate_device_similarity(self, device1: DeviceData, device2: DeviceData) -> float:
        """Calculate similarity between two devices"""
        factors = []
        
        # Browser similarity
        factors.append(1.0 if device1.browser == device2.browser else 0.0)
        
        # OS similarity
        factors.append(1.0 if device1.os == device2.os else 0.0)
        
        # Device type similarity
        factors.append(1.0 if device1.device_type == device2.device_type else 0.0)
        
        # Screen resolution similarity (within 10% range)
        if device1.screen_resolution and device2.screen_resolution:
            try:
                res1_parts = device1.screen_resolution.split('x')
                res2_parts = device2.screen_resolution.split('x')
                if len(res1_parts) == 2 and len(res2_parts) == 2:
                    res1_area = int(res1_parts[0]) * int(res1_parts[1])
                    res2_area = int(res2_parts[0]) * int(res2_parts[1])
                    area_ratio = min(res1_area, res2_area) / max(res1_area, res2_area)
                    factors.append(area_ratio)
                else:
                    factors.append(0.5)
            except:
                factors.append(0.5)
        else:
            factors.append(0.5)
        
        # Language similarity
        factors.append(1.0 if device1.language == device2.language else 0.0)
        
        # Average similarity
        return sum(factors) / len(factors)
    
    def _identify_device_risk_factors(self, current_device: DeviceData,
                                    historical_devices: List[DeviceData],
                                    uniqueness_score: float) -> List[str]:
        """Identify device-based risk factors"""
        risk_factors = []
        
        # New device
        is_new_device = not any(
            hist.device_id == current_device.device_id 
            for hist in historical_devices
        )
        
        if is_new_device:
            risk_factors.append("new_device")
        
        # Unusual browser/OS combination
        if (current_device.browser not in self.common_browsers or 
            current_device.os not in self.common_os):
            risk_factors.append("unusual_browser_os")
        
        # Multiple devices in short time
        if len(historical_devices) >= 3:
            recent_devices = set(hist.device_id for hist in historical_devices[-5:])
            if len(recent_devices) >= 3:
                risk_factors.append("multiple_devices_short_time")
        
        # Suspicious user agent
        if "bot" in current_device.user_agent.lower() or "crawler" in current_device.user_agent.lower():
            risk_factors.append("bot_user_agent")
        
        # Disabled security features
        if not current_device.cookies_enabled:
            risk_factors.append("cookies_disabled")
        
        if not current_device.javascript_enabled:
            risk_factors.append("javascript_disabled")
        
        # High uniqueness score (might indicate device spoofing)
        if uniqueness_score > 0.8 and not is_new_device:
            risk_factors.append("high_uniqueness_score")
        
        # Unusual plugin configuration
        if len(current_device.plugins) > 20:  # Too many plugins
            risk_factors.append("suspicious_plugin_count")
        
        return risk_factors
    
    def _calculate_device_risk(self, current_device: DeviceData,
                             risk_factors: List[str]) -> DeviceRisk:
        """Calculate overall device risk level"""
        risk_score = 0
        
        for factor in risk_factors:
            if factor == "bot_user_agent":
                risk_score += 50
            elif factor == "multiple_devices_short_time":
                risk_score += 30
            elif factor == "cookies_disabled":
                risk_score += 20
            elif factor == "javascript_disabled":
                risk_score += 20
            elif factor == "high_uniqueness_score":
                risk_score += 25
            elif factor == "new_device":
                risk_score += 15
            elif factor == "unusual_browser_os":
                risk_score += 10
            elif factor == "suspicious_plugin_count":
                risk_score += 15
        
        # Determine risk level
        if risk_score >= 70:
            return DeviceRisk.SUSPICIOUS
        elif risk_score >= 50:
            return DeviceRisk.HIGH
        elif risk_score >= 25:
            return DeviceRisk.MEDIUM
        else:
            return DeviceRisk.LOW
    
    def _calculate_device_confidence(self, current_device: DeviceData,
                                   historical_devices: List[DeviceData]) -> float:
        """Calculate confidence in device analysis"""
        confidence = 1.0
        
        # Device ID availability affects confidence
        if not current_device.device_id or current_device.device_id == "unknown":
            confidence -= 0.3
        
        # User agent parsing affects confidence
        if not current_device.browser or current_device.browser == "Unknown":
            confidence -= 0.2
        
        # Historical data affects confidence
        if len(historical_devices) < 2:
            confidence -= 0.2
        
        # Disabled features might indicate evasion
        if not current_device.cookies_enabled or not current_device.javascript_enabled:
            confidence -= 0.1
        
        return max(0.1, min(1.0, confidence))
    
    def _generate_device_recommendations(self, risk_factors: List[str],
                                       risk_level: DeviceRisk) -> List[str]:
        """Generate recommendations based on device analysis"""
        recommendations = []
        
        if "bot_user_agent" in risk_factors:
            recommendations.append("Block transaction - automated/bot activity detected")
        
        if "multiple_devices_short_time" in risk_factors:
            recommendations.append("Review account for device sharing")
            recommendations.append("Verify customer identity")
        
        if "new_device" in risk_factors:
            recommendations.append("Verify customer identity for new device")
            recommendations.append("Consider additional authentication")
        
        if "cookies_disabled" in risk_factors or "javascript_disabled" in risk_factors:
            recommendations.append("Review for privacy settings or evasion")
        
        if risk_level in [DeviceRisk.HIGH, DeviceRisk.SUSPICIOUS]:
            recommendations.append("Flag for manual review")
            recommendations.append("Consider device fingerprinting")
        
        return recommendations
    
    def get_user_device_profile(self, user_id: str) -> Dict[str, Any]:
        """Get comprehensive device profile for user"""
        devices = self.user_devices.get(user_id, [])
        
        if not devices:
            return {'user_id': user_id, 'status': 'no_device_data'}
        
        # Calculate statistics
        browsers = [dev.browser for dev in devices]
        os_systems = [dev.os for dev in devices]
        device_types = [dev.device_type for dev in devices]
        
        return {
            'user_id': user_id,
            'total_devices': len(devices),
            'unique_devices': len(set(dev.device_id for dev in devices)),
            'device_breakdown': {
                'browsers': list(set(browsers)),
                'operating_systems': list(set(os_systems)),
                'device_types': list(set(device_types))
            },
            'recent_devices': [
                {
                    'device_id': dev.device_id,
                    'browser': dev.browser,
                    'os': dev.os,
                    'device_type': dev.device_type,
                    'first_seen': dev.metadata.get('first_seen', 'Unknown')
                }
                for dev in devices[-5:]  # Last 5 devices
            ],
            'risk_assessment': {
                'devices_with_high_risk': len([
                    dev for dev in devices 
                    if dev.risk_level in [DeviceRisk.HIGH, DeviceRisk.SUSPICIOUS]
                ]),
                'most_common_browser': max(set(browsers), key=browsers.count) if browsers else "Unknown",
                'most_common_os': max(set(os_systems), key=os_systems.count) if os_systems else "Unknown"
            }
        }


class GeoDeviceAnalysisSystem:
    """Combined geolocation and device analysis system"""
    
    def __init__(self):
        self.geo_analyzer = GeoLocationAnalyzer()
        self.device_analyzer = DeviceFingerprintAnalyzer()
    
    def analyze_transaction(self, transaction_id: str, user_id: str,
                          location_data: Dict[str, Any], device_data: Dict[str, Any],
                          ip_address: str) -> Dict[str, Any]:
        """Analyze transaction for location and device fraud"""
        # Perform location analysis
        location_analysis = self.geo_analyzer.analyze_location(
            transaction_id, user_id, location_data, ip_address
        )
        
        # Perform device analysis
        device_analysis = self.device_analyzer.analyze_device(
            transaction_id, user_id, device_data
        )
        
        # Combine results
        combined_risk = self._calculate_combined_risk(location_analysis, device_analysis)
        combined_recommendations = self._combine_recommendations(
            location_analysis.recommendations, 
            device_analysis.recommendations
        )
        
        return {
            'transaction_id': transaction_id,
            'user_id': user_id,
            'location_analysis': asdict(location_analysis),
            'device_analysis': asdict(device_analysis),
            'combined_risk': {
                'overall_risk_level': combined_risk['level'],
                'risk_score': combined_risk['score'],
                'primary_concerns': combined_risk['concerns']
            },
            'recommendations': combined_recommendations,
            'timestamp': datetime.now().isoformat()
        }
    
    def _calculate_combined_risk(self, location_analysis: LocationAnalysis,
                               device_analysis: DeviceAnalysis) -> Dict[str, Any]:
        """Calculate combined risk from location and device analysis"""
        # Risk level mapping
        risk_mapping = {
            'low': 1,
            'medium': 2,
            'high': 3,
            'critical': 4,
            'suspicious': 4
        }
        
        location_risk = risk_mapping.get(location_analysis.overall_risk.value, 2)
        device_risk = risk_mapping.get(device_analysis.overall_risk.value, 2)
        
        # Combined risk score (weighted average)
        combined_score = (location_risk * 0.6 + device_risk * 0.4) * 25  # Scale to 0-100
        
        # Determine overall level
        if combined_score >= 80:
            level = "critical"
        elif combined_score >= 60:
            level = "high"
        elif combined_score >= 40:
            level = "medium"
        else:
            level = "low"
        
        # Identify primary concerns
        concerns = []
        if location_analysis.overall_risk in [LocationRisk.HIGH, LocationRisk.CRITICAL]:
            concerns.append("location_risk")
        if device_analysis.overall_risk in [DeviceRisk.HIGH, DeviceRisk.SUSPICIOUS]:
            concerns.append("device_risk")
        
        return {
            'level': level,
            'score': combined_score,
            'concerns': concerns
        }
    
    def _combine_recommendations(self, location_recommendations: List[str],
                               device_recommendations: List[str]) -> List[str]:
        """Combine recommendations from both analyses"""
        all_recommendations = location_recommendations + device_recommendations
        
        # Remove duplicates while preserving order
        unique_recommendations = []
        seen = set()
        
        for rec in all_recommendations:
            if rec not in seen:
                unique_recommendations.append(rec)
                seen.add(rec)
        
        return unique_recommendations
    
    def get_user_profiles(self, user_id: str) -> Dict[str, Any]:
        """Get comprehensive user profiles"""
        return {
            'user_id': user_id,
            'location_profile': self.geo_analyzer.get_user_location_profile(user_id),
            'device_profile': self.device_analyzer.get_user_device_profile(user_id)
        }


# Example usage and testing
if __name__ == "__main__":
    async def test_geo_device_analysis():
        """Test the geo-device analysis system"""
        system = GeoDeviceAnalysisSystem()
        
        # Sample transaction data
        location_data = {
            'latitude': 37.7749,
            'longitude': -122.4194,
            'accuracy': 50,
            'country': 'US',
            'region': 'California',
            'city': 'San Francisco',
            'timezone': 'America/Los_Angeles'
        }
        
        device_data = {
            'device_id': 'device_001',
            'user_agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            'device_type': 'Desktop',
            'screen_resolution': '1920x1080',
            'language': 'en-US',
            'timezone': 'America/Los_Angeles',
            'cookies_enabled': True,
            'javascript_enabled': True,
            'plugins': []
        }
        
        # Analyze transaction
        result = system.analyze_transaction(
            'tx_001', 'user_123', location_data, device_data, '192.168.1.1'
        )
        
        print("Geo-Device Analysis Results:")
        print(f"Transaction: {result['transaction_id']}")
        print(f"Combined Risk: {result['combined_risk']['overall_risk_level']}")
        print(f"Risk Score: {result['combined_risk']['risk_score']}")
        print(f"Recommendations: {len(result['recommendations'])}")
        
        for rec in result['recommendations']:
            print(f"  - {rec}")
    
    # Run test
    # asyncio.run(test_geo_device_analysis())