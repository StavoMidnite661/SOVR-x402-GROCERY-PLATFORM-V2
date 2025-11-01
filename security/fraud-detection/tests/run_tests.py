"""
Test runner script for fraud detection system tests.
"""
import pytest
import sys
import os
import argparse
from pathlib import Path

# Add the project root to Python path
project_root = Path(__file__).parent.parent
sys.path.insert(0, str(project_root))


def run_tests(test_type="all", verbose=True, coverage=True, markers=None):
    """
    Run fraud detection system tests.
    
    Args:
        test_type: Type of tests to run ("unit", "integration", "performance", "all")
        verbose: Enable verbose output
        coverage: Generate coverage report
        markers: List of pytest markers to include
    """
    
    # Base pytest arguments
    pytest_args = [
        __file__,
        "--tb=short",
        "--strict-markers",
        "-ra"
    ]
    
    # Add verbosity
    if verbose:
        pytest_args.append("-v")
    else:
        pytest_args.append("-q")
    
    # Add markers based on test type
    if test_type == "unit":
        pytest_args.extend(["-m", "unit or not integration"])
    elif test_type == "integration":
        pytest_args.extend(["-m", "integration"])
    elif test_type == "performance":
        pytest_args.extend(["-m", "performance"])
    elif test_type == "ml":
        pytest_args.extend(["-m", "ml"])
    elif test_type == "real_time":
        pytest_args.extend(["-m", "real_time"])
    
    # Add custom markers if specified
    if markers:
        for marker in markers:
            pytest_args.extend(["-m", marker])
    
    # Add coverage options
    if coverage:
        pytest_args.extend([
            "--cov=ml_models",
            "--cov=monitoring", 
            "--cov=behavioral",
            "--cov=risk_scoring",
            "--cov=lists",
            "--cov=velocity",
            "--cov=geolocation",
            "--cov=integration",
            "--cov=alerts",
            "--cov=fraud_detection_service",
            "--cov-report=term-missing",
            "--cov-report=html:htmlcov"
        ])
    
    # Add other useful options
    pytest_args.extend([
        "--durations=10",  # Show 10 slowest tests
        "--disable-warnings",
        "--maxfail=5",  # Stop after 5 failures
    ])
    
    # Run pytest
    print(f"Running fraud detection tests...")
    print(f"Test types: {test_type}")
    print(f"Coverage: {coverage}")
    print(f"Verbose: {verbose}")
    print("-" * 50)
    
    return pytest.main(pytest_args)


def run_specific_test_files(files):
    """Run specific test files."""
    pytest_args = files + [
        "--tb=short",
        "-v",
        "--strict-markers",
        "--durations=10"
    ]
    
    print(f"Running specific test files: {files}")
    return pytest.main(pytest_args)


def run_with_custom_config(config_file):
    """Run tests with custom pytest configuration."""
    pytest_args = [
        __file__,
        "-c", config_file,
        "--tb=short",
        "-v"
    ]
    
    print(f"Running tests with config: {config_file}")
    return pytest.main(pytest_args)


def generate_test_report():
    """Generate a comprehensive test report."""
    print("\n" + "="*60)
    print("FRAUD DETECTION SYSTEM - TEST REPORT")
    print("="*60)
    
    # Run different test categories
    categories = [
        ("Unit Tests", "unit"),
        ("ML Tests", "ml"), 
        ("Integration Tests", "integration"),
        ("Performance Tests", "performance"),
        ("Real-time Tests", "real_time")
    ]
    
    results = {}
    
    for category_name, category_marker in categories:
        print(f"\n{category_name}...")
        exit_code = run_tests(
            test_type=category_marker,
            verbose=False,
            coverage=False
        )
        results[category_name] = exit_code == 0
    
    # Summary
    print("\n" + "="*60)
    print("TEST SUMMARY")
    print("="*60)
    
    for category_name, passed in results.items():
        status = "PASSED" if passed else "FAILED"
        print(f"{category_name:.<30} {status}")
    
    all_passed = all(results.values())
    print(f"\nOverall Status: {'ALL TESTS PASSED' if all_passed else 'SOME TESTS FAILED'}")
    
    return 0 if all_passed else 1


def main():
    """Main entry point for test runner."""
    parser = argparse.ArgumentParser(description="Fraud Detection System Test Runner")
    
    parser.add_argument(
        "--type",
        choices=["all", "unit", "integration", "performance", "ml", "real_time"],
        default="all",
        help="Type of tests to run"
    )
    
    parser.add_argument(
        "--files",
        nargs="+",
        help="Specific test files to run"
    )
    
    parser.add_argument(
        "--config",
        help="Custom pytest configuration file"
    )
    
    parser.add_argument(
        "--no-coverage",
        action="store_true",
        help="Disable coverage report"
    )
    
    parser.add_argument(
        "--quiet",
        action="store_true",
        help="Quiet mode (less verbose)"
    )
    
    parser.add_argument(
        "--report",
        action="store_true",
        help="Generate comprehensive test report"
    )
    
    parser.add_argument(
        "--markers",
        nargs="+",
        help="Additional pytest markers to include"
    )
    
    args = parser.parse_args()
    
    try:
        if args.files:
            # Run specific files
            exit_code = run_with_custom_config(args.files)
        elif args.config:
            # Run with custom config
            exit_code = run_with_custom_config(args.config)
        elif args.report:
            # Generate comprehensive report
            exit_code = generate_test_report()
        else:
            # Run based on type
            exit_code = run_tests(
                test_type=args.type,
                verbose=not args.quiet,
                coverage=not args.no_coverage,
                markers=args.markers
            )
        
        sys.exit(exit_code)
        
    except KeyboardInterrupt:
        print("\nTest execution interrupted by user")
        sys.exit(1)
    except Exception as e:
        print(f"Error running tests: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()