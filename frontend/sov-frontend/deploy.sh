#!/bin/bash

# SOVR Financial Platform - Frontend Deployment Script
# This script helps you quickly set up and deploy the SOVR frontend

echo "🚀 SOVR Financial Platform - Frontend Setup"
echo "==========================================="

# Check if we're in the right directory
if [ ! -f "package.json" ]; then
    echo "❌ Error: Please run this script from the frontend/sov-frontend directory"
    exit 1
fi

echo "📦 Installing dependencies..."
pnpm install --prefer-offline

if [ $? -eq 0 ]; then
    echo "✅ Dependencies installed successfully!"
else
    echo "❌ Failed to install dependencies"
    exit 1
fi

echo ""
echo "🔧 Environment Configuration"
echo "============================"

# Check if .env exists
if [ ! -f ".env" ]; then
    echo "📋 Creating environment file from .env.example..."
    cp .env.example .env
    echo "✅ Environment file created!"
else
    echo "✅ Environment file already exists"
fi

echo ""
echo "🎯 Setup Options"
echo "==============="
echo "1. Development (npm run dev)"
echo "2. Production Build (npm run build)"
echo "3. Preview Production (npm run preview)"

read -p "Select an option (1-3): " choice

case $choice in
    1)
        echo ""
        echo "🛠️  Starting development server..."
        echo "📍 Frontend URL: http://localhost:3000/"
        echo ""
        echo "💡 Tips:"
        echo "- Backend services should be running on ports 3001-3005"
        echo "- Install MetaMask or compatible wallet for testing"
        echo "- Check SETUP_GUIDE.md for backend setup instructions"
        echo ""
        npm run dev
        ;;
    2)
        echo ""
        echo "🏗️  Building for production..."
        npm run build
        if [ $? -eq 0 ]; then
            echo "✅ Build completed successfully!"
            echo "📁 Output directory: dist/"
        else
            echo "❌ Build failed"
            exit 1
        fi
        ;;
    3)
        echo ""
        echo "🔍 Starting preview server..."
        echo "📍 Preview URL: http://localhost:4173/"
        echo ""
        npm run preview
        ;;
    *)
        echo "❌ Invalid option"
        exit 1
        ;;
esac

echo ""
echo "🎉 Frontend setup complete!"
echo ""
echo "📚 Next Steps:"
echo "1. Set up backend services (see SETUP_GUIDE.md)"
echo "2. Configure environment variables in .env"
echo "3. Deploy smart contracts to Base network"
echo "4. Start the development server"
echo ""
echo "🆘 Need Help?"
echo "- Check README.md for comprehensive documentation"
echo "- Review SETUP_GUIDE.md for backend setup"
echo "- Visit http://localhost:3000/ when server is running"
echo ""
echo "Happy building! 🚀"
