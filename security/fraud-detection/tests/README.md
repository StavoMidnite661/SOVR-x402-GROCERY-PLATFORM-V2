# Fraud Detection System - Testing Suite

This directory contains a comprehensive testing suite for the fraud detection and transaction monitoring system. The tests ensure the reliability, performance, and correctness of all fraud detection components.

## Test Structure

```
tests/
├── conftest.py                    # Shared test fixtures and configuration
├── pytest.ini                    # Pytest configuration
├── test_ml_models.py             # ML fraud detection models tests
├── test_monitoring.py            # Transaction monitoring tests
├── test_risk_scoring.py          # Risk scoring engine tests
├── test_behavioral_analysis.py   # Behavioral analysis tests
├── test_velocity_and_lists.py    # Velocity checking and list management tests
├── test_geo_integration_alerts.py # Geolocation, integration, and alerts tests
├── test_integration_performance.py # End-to-end integration and performance tests
├── test-requirements.txt         # Testing dependencies
├── run_tests.py                  # Test runner script
└── README.md                     # This file
```

## Test Categories

### 1. Unit Tests
- **ML Models** (`test_ml_models.py`): Tests for Isolation Forest and Neural Network detectors
- **Transaction Monitoring** (`test_monitoring.py`): Rule engine and pattern detection tests
- **Risk Scoring** (`test_risk_scoring.py`): Comprehensive risk assessment tests
- **Behavioral Analysis** (`test_behavioral_analysis.py`): User behavior and anomaly detection tests
- **Velocity & Lists** (`test_velocity_and_lists.py`): Velocity checking and blacklist/whitelist tests
- **Geo/Integration/Alerts** (`test_geo_integration_alerts.py`): Geolocation, device analysis, gateway integration, and alert system tests

### 2. Integration Tests
- End-to-end transaction analysis workflow
- Real-time transaction streaming
- User behavioral profiling workflow
- Cross-component data consistency
- Error handling and recovery

### 3. Performance Tests
- Single transaction processing latency
- Batch processing throughput
- Concurrent transaction processing
- Real-time streaming performance
- Memory usage under load
- Database query performance
- ML model prediction performance
- System scalability limits

## Running Tests

### Prerequisites

1. Install main dependencies:
```bash
pip install -r ../requirements.txt
```

2. Install test dependencies:
```bash
pip install -r test-requirements.txt
```

3. Start required services (for integration tests):
```bash
# Redis
redis-server --port 6379

# Kafka (if testing real-time features)
kafka-server-start.sh config/server.properties

# PostgreSQL (if testing persistence)
sudo service postgresql start
```

### Running All Tests

```bash
# Run all tests with coverage
python run_tests.py

# Run all tests without coverage
python run_tests.py --no-coverage

# Generate comprehensive test report
python run_tests.py --report
```

### Running Specific Test Types

```bash
# Unit tests only
python run_tests.py --type unit

# Integration tests only
python run_tests.py --type integration

# Performance tests only
python run_tests.py --type performance

# ML-specific tests
python run_tests.py --type ml

# Real-time processing tests
python run_tests.py --type real_time
```

### Running Specific Test Files

```bash
# Run specific test file
python run_tests.py --files test_ml_models.py

# Run multiple specific files
python run_tests.py --files test_ml_models.py test_risk_scoring.py
```

### Running with Custom Markers

```bash
# Run only slow tests
python run_tests.py --markers slow

# Run only high-priority tests
python run_tests.py --markers high_priority

# Combine with test type
python run_tests.py --type unit --markers ml
```

## Test Configuration

### Pytest Configuration (`pytest.ini`)

- Test discovery patterns
- Coverage options
- Custom markers for test categorization
- Output formatting and reporting

### Test Fixtures (`conftest.py`)

- **Mock Services**: Redis, Kafka, HTTP clients
- **Realistic Data**: Transaction patterns, user profiles, suspicious scenarios
- **Performance Monitors**: Timing and throughput measurement
- **Configuration**: Test-specific settings

### Environment Setup

Tests use environment variables and mocked services to ensure:
- No external dependencies during unit tests
- Consistent test data and behavior
- Proper isolation between test cases
- No impact on production systems

## Test Markers

Tests are categorized using pytest markers:

- `@pytest.mark.unit`: Unit tests for individual components
- `@pytest.mark.integration`: Integration tests for end-to-end workflows
- `@pytest.mark.performance`: Performance benchmarks
- `@pytest.mark.ml`: Machine learning component tests
- `@pytest.mark.real_time`: Real-time processing tests
- `@pytest.mark.slow`: Long-running tests (>5 seconds)
- `@pytest.mark.high_priority`: Critical functionality tests

## Performance Benchmarks

The performance tests measure:

### Latency Targets
- Single transaction processing: <1 second average
- Batch processing: >3 transactions/second
- Concurrent processing: >2.5 transactions/second
- ML model predictions: <100ms average

### Throughput Targets
- Real-time streaming: >8 transactions/second
- Batch processing (100 transactions): <30 seconds
- Concurrent processing (50 transactions): <20 seconds

### Resource Usage
- Memory usage: <500MB increase under load
- Peak memory: <1GB for 200 transactions
- Database queries: <500ms average response time

## Coverage Goals

Target code coverage:
- **ML Models**: 95%+
- **Transaction Monitoring**: 90%+
- **Risk Scoring**: 95%+
- **Behavioral Analysis**: 85%+
- **Velocity & Lists**: 90%+
- **Geo/Integration/Alerts**: 85%+
- **Overall System**: 90%+

Coverage reports are generated in `htmlcov/index.html`.

## Continuous Integration

### GitHub Actions Configuration

The test suite is designed to run in CI/CD pipelines:

```yaml
# Example GitHub Actions workflow
name: Fraud Detection Tests
on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    services:
      redis:
        image: redis:7
        ports:
          - 6379:6379
      postgres:
        image: postgres:14
        env:
          POSTGRES_PASSWORD: postgres
        ports:
          - 5432:5432
    
    steps:
      - uses: actions/checkout@v3
      - name: Set up Python
        uses: actions/setup-python@v4
        with:
          python-version: '3.9'
      
      - name: Install dependencies
        run: |
          pip install -r requirements.txt
          pip install -r tests/test-requirements.txt
      
      - name: Run tests
        run: python tests/run_tests.py --type all
      
      - name: Upload coverage
        uses: codecov/codecov-action@v3
        with:
          file: ./htmlcov/coverage.xml
```

## Test Data Management

### Realistic Test Data

The test suite includes:
- **Normal Transactions**: Legitimate transaction patterns for baseline testing
- **Suspicious Transactions**: Fraudulent patterns for detection testing
- **User Profiles**: Behavioral patterns and historical data
- **Geographic Data**: Location-based test scenarios
- **Device Fingerprints**: Device identification patterns

### Data Generation

Test data is generated using:
- `faker` library for realistic data generation
- Custom generators for fraud-specific scenarios
- Parameterized tests for edge cases
- Synthetic data for performance testing

## Mock Services

### Redis Mock
- Simulates all Redis operations
- Provides consistent test data
- Supports Redis data structures (strings, hashes, sets, sorted sets)

### Kafka Mock
- Simulates message publishing and consumption
- Supports topic management
- Enables streaming scenario testing

### HTTP Mock
- Simulates external API calls
- Handles timeout and error scenarios
- Supports webhook testing

## Best Practices

### Test Organization
- One test class per component
- Descriptive test method names
- Clear separation of test setup, execution, and assertions
- Minimal test interdependencies

### Mock Usage
- Mock external dependencies (Redis, Kafka, HTTP APIs)
- Use fixture-based mocking for consistency
- Reset mocks between tests to avoid state leakage

### Performance Testing
- Measure actual performance, not just correctness
- Use realistic data volumes
- Test under various load conditions
- Monitor resource usage during tests

### Error Handling
- Test both success and failure scenarios
- Verify appropriate error messages
- Test system recovery from errors
- Validate graceful degradation

## Debugging Tests

### Running Individual Tests

```bash
# Run specific test method
python -m pytest test_ml_models.py::TestIsolationForestDetector::test_train -v

# Run test with debug output
python -m pytest test_ml_models.py::test_train -v -s --tb=long

# Drop into debugger on failure
python -m pytest test_ml_models.py::test_train -v --pdb
```

### Viewing Coverage

```bash
# Generate and view HTML coverage report
python -m pytest --cov=. --cov-report=html
open htmlcov/index.html
```

### Test Timing

```bash
# Show slowest 10 tests
python -m pytest --durations=10

# Profile test execution
python -m pytest --profile
```

## Troubleshooting

### Common Issues

1. **Redis Connection Errors**: Ensure Redis server is running
2. **Kafka Connection Errors**: Start Kafka broker before running tests
3. **Import Errors**: Check Python path and module imports
4. **Timeout Errors**: Increase timeout for slow tests
5. **Memory Issues**: Use fixture cleanup and garbage collection

### Debug Mode

```bash
# Enable debug logging
python -m pytest --log-level=DEBUG --log-cli=true

# Verbose output with full traceback
python -m pytest -vv --tb=long
```

## Contributing

When adding new tests:

1. Follow the existing test structure and naming conventions
2. Add appropriate pytest markers
3. Include both positive and negative test cases
4. Add performance benchmarks for new components
5. Update this README if adding new test categories
6. Ensure new tests pass in the CI/CD pipeline

## Contact

For questions about the test suite, contact the development team or create an issue in the project repository.